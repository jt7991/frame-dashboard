migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  users.listRule = 'id = @request.auth.id';
  users.viewRule = 'id = @request.auth.id';
  users.createRule = null;
  users.updateRule = 'id = @request.auth.id';
  users.deleteRule = null;
  users.passwordAuth = { enabled: true, identityFields: ['email'] };
  app.save(users);
  const owner = '@request.auth.collectionName = "users" && owner = @request.auth.id';
  const ownerField = () => ({ name: 'owner', type: 'relation', collectionId: users.id, required: true, maxSelect: 1, cascadeDelete: true });
  const dashboards = new Collection({ type: 'base', name: 'dashboards',
    listRule: owner, viewRule: owner, createRule: owner,
    updateRule: owner + ' && @request.body.owner:changed = false', deleteRule: owner,
    fields: [ownerField(), { name: 'title', type: 'text', required: true, max: 100 },
      { name: 'draft', type: 'json', required: true, maxSize: 131072 }],
  });
  app.save(dashboards);
  const albums = new Collection({ type: 'base', name: 'albums',
    listRule: owner, viewRule: owner, createRule: owner,
    updateRule: owner + ' && @request.body.owner:changed = false', deleteRule: owner,
    fields: [ownerField(), { name: 'title', type: 'text', required: true, max: 100 }],
  });
  app.save(albums);
  const photos = new Collection({ type: 'base', name: 'photos',
    listRule: owner, viewRule: owner, createRule: owner,
    updateRule: owner + ' && @request.body.owner:changed = false', deleteRule: owner,
    fields: [ownerField(), { name: 'album', type: 'relation', collectionId: albums.id, maxSelect: 1 },
      { name: 'caption', type: 'text', max: 300 },
      { name: 'image', type: 'file', required: true, maxSelect: 1, maxSize: 20971520,
        mimeTypes: ['image/jpeg', 'image/png', 'image/webp'], protected: true,
        thumbs: ['1920x1080', '960x540', '480x270'] }],
  });
  app.save(photos);
  const devices = new Collection({ type: 'auth', name: 'devices',
    listRule: owner, viewRule: owner, createRule: null, updateRule: null, deleteRule: owner,
    fields: [ownerField(), { name: 'label', type: 'text', required: true, max: 100 },
      { name: 'dashboard', type: 'relation', collectionId: dashboards.id, required: true, maxSelect: 1, cascadeDelete: true }],
    passwordAuth: { enabled: true, identityFields: ['email'] },
  });
  app.save(devices);
  const readPublication = owner + ' || (@request.auth.collectionName = "devices" && dashboard = @request.auth.dashboard)';
  const publications = new Collection({ type: 'base', name: 'publications',
    listRule: readPublication, viewRule: readPublication,
    createRule: null, updateRule: null, deleteRule: null,
    fields: [ownerField(), { name: 'dashboard', type: 'relation', collectionId: dashboards.id, required: true, maxSelect: 1, cascadeDelete: true },
      { name: 'layout', type: 'json', required: true, maxSize: 131072 },
      { name: 'revision', type: 'number', required: true, onlyInt: true, min: 1 },
      { name: 'publishedAt', type: 'date', required: true },
      { name: 'photos', type: 'relation', collectionId: photos.id, maxSelect: 200 }],
    indexes: ['CREATE UNIQUE INDEX idx_publication_dashboard ON publications (dashboard)'],
  });
  app.save(publications);
  const photoRead = owner + ' || (@request.auth.collectionName = "devices" && publications_via_photos.dashboard ?= @request.auth.dashboard)';
  photos.listRule = photoRead; photos.viewRule = photoRead; app.save(photos);
}, (app) => {
  for (const name of ['publications', 'devices', 'photos', 'albums', 'dashboards', 'users']) {
    app.delete(app.findCollectionByNameOrId(name));
  }
});
