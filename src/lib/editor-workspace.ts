import PocketBase, { BaseAuthStore, type RecordModel } from 'pocketbase';

type PhotoUrls = (pb: PocketBase, photos: RecordModel[]) => Promise<Record<string, string>>;
const refreshCommits = new WeakMap<BaseAuthStore, { token: string; record: BaseAuthStore['record'] }>();

export async function loadEditorWorkspace(shared: PocketBase, requested: string | null, photoUrls: PhotoUrls) {
  const token = shared.authStore.token;
  const identity = shared.authStore.record;
  if (!shared.authStore.isValid || !identity?.id) return { workspace: null };
  const owner = identity.id;
  let authChanged = false;
  let expectedToken = token;
  const unsubscribe = shared.authStore.onChange((nextToken, nextRecord) => {
    const refresh = refreshCommits.get(shared.authStore);
    if (!authChanged && refresh && nextToken === refresh.token && nextRecord?.id === refresh.record?.id && nextRecord?.id === owner) {
      expectedToken = nextToken;
    } else {
      authChanged = true;
    }
  });
  const isCurrent = () => !authChanged && shared.authStore.token === expectedToken && shared.authStore.record?.id === owner;
  const pb = new PocketBase(shared.baseURL, new BaseAuthStore());
  pb.authStore.save(token, structuredClone(identity));
  try {
    await pb.collection('users').authRefresh({ requestKey: null });
    if (!isCurrent() || pb.authStore.record?.id !== owner) return { workspace: null };
    const [surfaces, photos] = await Promise.all([
      pb.collection('dashboards').getFullList({ requestKey: null }),
      pb.collection('photos').getFullList({ requestKey: null }),
    ]);
    if (!isCurrent()) return { workspace: null };
    const blank = requested === 'new' || requested === 'eink';
    const target = blank ? '' : surfaces.find(surface => surface.id === requested)?.id || surfaces[0]?.id || '';
    const [record, publications, devices, urls] = await Promise.all([
      target ? pb.collection('dashboards').getOne(target, { requestKey: null }) : null,
      target ? pb.collection('publications').getList(1, 1, { filter: pb.filter('dashboard = {:id}', { id: target }), requestKey: null }) : null,
      target ? pb.collection('devices').getFullList({ filter: pb.filter('dashboard = {:id}', { id: target }), requestKey: null }) : [],
      photoUrls(pb, photos),
    ]);
    if (!isCurrent()) return { workspace: null };
    const workspace = {
      loadId: crypto.randomUUID(), owner,
      surfaces, photos, urls, record, devices,
      published: publications?.items.length ? JSON.stringify(publications.items[0].layout) : '',
      notice: requested && requested !== 'new' && requested !== 'eink' && requested !== target ? 'The requested surface is unavailable. Your first surface is open instead.' : '',
    };
    if (shared.authStore.token === token) {
      const refresh = { token: pb.authStore.token, record: pb.authStore.record };
      refreshCommits.set(shared.authStore, refresh);
      try {
        shared.authStore.save(refresh.token, refresh.record);
      } finally {
        refreshCommits.delete(shared.authStore);
      }
    }
    if (!isCurrent()) return { workspace: null };
    return { workspace };
  } catch (cause) {
    if (!isCurrent()) return { workspace: null };
    const status = (cause as { status?: number } | null)?.status;
    if (status === 401 || status === 403) {
      if (shared.authStore.token === token) shared.authStore.clear();
      return { workspace: null };
    }
    throw cause;
  } finally {
    unsubscribe();
  }
}
