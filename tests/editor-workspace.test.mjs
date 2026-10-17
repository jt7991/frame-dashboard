import { test } from 'node:test';
import assert from 'node:assert/strict';
import PocketBase, { BaseAuthStore, LocalAuthStore } from 'pocketbase';
import { loadEditorWorkspace } from '../src/lib/editor-workspace.ts';

const userA = { id: 'owner-a', collectionName: 'users' };
const userB = { id: 'owner-b', collectionName: 'users' };
const token = (owner, version = 'initial') => `header.${Buffer.from(JSON.stringify({ sub: owner.id, exp: 4102444800, version })).toString('base64url')}.signature`;
const initialToken = token(userA);
const refreshedToken = token(userA, 'refreshed');
const dashboard = { id: 'surface-a', title: 'A surface', draft: { widgets: [] } };
const photo = { id: 'photo-a', collectionId: 'photos', image: 'a.jpg' };
const publication = { id: 'publication-a', layout: { widgets: ['published'] } };
const device = { id: 'device-a', dashboard: dashboard.id };
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const sharedClient = () => {
  const pb = new PocketBase('https://frame.example.test', new BaseAuthStore());
  pb.authStore.save(initialToken, { ...userA });
  return pb;
};
const photoUrls = async (pb, photos) => {
  assert.equal(pb.authStore.record.id, userA.id);
  assert.equal(pb.authStore.token, refreshedToken);
  const fileToken = await pb.files.getToken({ requestKey: null });
  return Object.fromEntries(photos.map(photo => [photo.id, pb.files.getURL(photo, photo.image, { token: fileToken })]));
};
function mockAPI(t, intercept = async () => undefined) {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname;
    const authorization = new Headers(options.headers).get('authorization');
    requests.push({ path, authorization });
    const intercepted = await intercept(path, options);
    if (intercepted) return intercepted;
    if (path.endsWith('/auth-refresh')) return Response.json({ token: refreshedToken, record: userA });
    assert.equal(authorization, refreshedToken, 'all data and file requests use the isolated refreshed token');
    if (path === '/api/files/token') return Response.json({ token: 'file-token-a' });
    if (path.endsWith(`/dashboards/records/${dashboard.id}`)) return Response.json(dashboard);
    const collection = path.match(/\/collections\/(\w+)\/records$/)?.[1];
    const items = { dashboards: [dashboard], photos: [photo], publications: [publication], devices: [device] }[collection];
    assert.ok(items, `unexpected request: ${path}`);
    return Response.json({ page: 1, perPage: 500, totalPages: 1, totalItems: items.length, items });
  });
  return requests;
}

test('workspace keeps its captured owner, response shape, and isolated refreshed auth', async t => {
  const shared = sharedClient();
  const requests = mockAPI(t);
  const { workspace } = await loadEditorWorkspace(shared, 'unavailable', photoUrls);
  assert.equal(workspace.owner, userA.id);
  assert.match(workspace.loadId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(workspace.surfaces, [dashboard]);
  assert.deepEqual(workspace.photos, [photo]);
  assert.deepEqual(workspace.record, dashboard);
  assert.deepEqual(workspace.devices, [device]);
  assert.equal(workspace.published, JSON.stringify(publication.layout));
  assert.match(workspace.urls[photo.id], /token=file-token-a/);
  assert.equal(workspace.notice, 'The requested surface is unavailable. Your first surface is open instead.');
  assert.equal(requests[0].authorization, initialToken);
  assert.equal(shared.authStore.token, refreshedToken);
  assert.deepEqual(shared.authStore.record, userA);
});

test('new surface retains the empty workspace record shape', async t => {
  mockAPI(t);
  const { workspace } = await loadEditorWorkspace(sharedClient(), 'new', photoUrls);
  assert.equal(workspace.owner, userA.id);
  assert.equal(workspace.record, null);
  assert.deepEqual(workspace.devices, []);
  assert.equal(workspace.published, '');
  assert.equal(workspace.notice, '');
});

test('local auth storage may deserialize a fresh record for every read', async t => {
  const values=new Map();
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>values.get(key)??null,
    setItem:(key,value)=>values.set(key,value),
    removeItem:key=>values.delete(key),
  }});
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage;});
  const shared=new PocketBase('https://frame.example.test',new LocalAuthStore('frame-editor-test'));
  shared.authStore.save(initialToken,{...userA});
  mockAPI(t);
  const {workspace}=await loadEditorWorkspace(shared,dashboard.id,photoUrls);
  assert.equal(workspace.owner,userA.id);
  assert.equal(shared.authStore.token,refreshedToken);
});

test('delayed successful refresh after logout cannot resurrect auth', async t => {
  const shared = sharedClient();
  const started = deferred(), release = deferred();
  const requests = mockAPI(t, async path => {
    if (path.endsWith('/auth-refresh')) { started.resolve(); await release.promise; }
  });
  const pending = loadEditorWorkspace(shared, null, photoUrls);
  await started.promise;
  shared.authStore.clear();
  release.resolve();
  assert.deepEqual(await pending, { workspace: null });
  assert.equal(shared.authStore.token, '');
  assert.equal(shared.authStore.record, null);
  assert.equal(requests.length, 1, 'stale refresh must not start fetching records');
});

for (const status of [401, 403]) {
  test(`delayed ${status} after a new login cannot clear the new auth`, async t => {
    const shared = sharedClient();
    const started = deferred(), release = deferred();
    mockAPI(t, async path => {
      if (path.endsWith('/auth-refresh')) {
        started.resolve(); await release.promise;
        return Response.json({ message: 'Expired session' }, { status });
      }
    });
    const pending = loadEditorWorkspace(shared, null, photoUrls);
    await started.promise;
    shared.authStore.save(token(userB), { ...userB });
    release.resolve();
    assert.deepEqual(await pending, { workspace: null });
    assert.equal(shared.authStore.token, token(userB));
    assert.deepEqual(shared.authStore.record, userB);
  });
}

for (const path of ['/api/collections/dashboards/records', `/api/collections/dashboards/records/${dashboard.id}`, '/api/files/token']) {
  test(`identity change while fetching ${path} discards the old owner's workspace`, async t => {
    const shared = sharedClient();
    const started = deferred(), release = deferred();
    mockAPI(t, async requestPath => {
      if (requestPath === path) { started.resolve(); await release.promise; }
    });
    const pending = loadEditorWorkspace(shared, dashboard.id, photoUrls);
    await started.promise;
    assert.equal(shared.authStore.token, initialToken, 'refreshed auth remains isolated until the workspace is ready');
    shared.authStore.save(token(userB), { ...userB });
    release.resolve();
    assert.deepEqual(await pending, { workspace: null });
    assert.equal(shared.authStore.token, token(userB));
    assert.deepEqual(shared.authStore.record, userB);
  });
}

test('logout and login with the original credentials still invalidates an in-flight load', async t => {
  const shared = sharedClient();
  const started = deferred(), release = deferred();
  mockAPI(t, async path => {
    if (path.endsWith('/auth-refresh')) { started.resolve(); await release.promise; }
  });
  const pending = loadEditorWorkspace(shared, null, photoUrls);
  await started.promise;
  shared.authStore.clear();
  shared.authStore.save(initialToken, { ...userA });
  release.resolve();
  assert.deepEqual(await pending, { workspace: null });
  assert.equal(shared.authStore.token, initialToken);
});

test('overlapping loads can refresh the same session without discarding a pending workspace', async t => {
  const shared = sharedClient();
  const started = deferred(), release = deferred();
  let delayed = false;
  mockAPI(t, async path => {
    if (path.endsWith(`/dashboards/records/${dashboard.id}`) && !delayed) {
      delayed = true; started.resolve(); await release.promise;
    }
  });
  const pending = loadEditorWorkspace(shared, dashboard.id, photoUrls);
  await started.promise;
  const sibling = await loadEditorWorkspace(shared, 'new', photoUrls);
  assert.equal(sibling.workspace.owner, userA.id);
  assert.equal(shared.authStore.token, refreshedToken);
  release.resolve();
  const { workspace } = await pending;
  assert.equal(workspace.owner, userA.id);
  assert.deepEqual(workspace.record, dashboard);
  assert.equal(shared.authStore.token, refreshedToken);
});

test('a delayed record 401 cannot clear credentials refreshed by a sibling load', async t => {
  const shared = sharedClient();
  const started = deferred(), release = deferred();
  mockAPI(t, async path => {
    if (path.endsWith(`/dashboards/records/${dashboard.id}`)) {
      started.resolve(); await release.promise;
      return Response.json({ message: 'Expired session' }, { status: 401 });
    }
  });
  const pending = loadEditorWorkspace(shared, dashboard.id, photoUrls);
  await started.promise;
  await loadEditorWorkspace(shared, 'new', photoUrls);
  release.resolve();
  assert.deepEqual(await pending, { workspace: null });
  assert.equal(shared.authStore.token, refreshedToken);
  assert.deepEqual(shared.authStore.record, userA);
});

test('current unauthorized auth is cleared, while other errors still propagate', async t => {
  const shared = sharedClient();
  let status = 401;
  mockAPI(t, async () => Response.json({ message: 'Request failed' }, { status }));
  assert.deepEqual(await loadEditorWorkspace(shared, null, photoUrls), { workspace: null });
  assert.equal(shared.authStore.record, null);
  shared.authStore.save(initialToken, { ...userA });
  status = 500;
  await assert.rejects(loadEditorWorkspace(shared, null, photoUrls), { status: 500 });
  assert.equal(shared.authStore.token, initialToken);
});

test('signed-out loads return null without making requests', async t => {
  const requests = mockAPI(t);
  const shared = sharedClient();
  shared.authStore.clear();
  assert.deepEqual(await loadEditorWorkspace(shared, null, photoUrls), { workspace: null });
  assert.equal(requests.length, 0);
});
