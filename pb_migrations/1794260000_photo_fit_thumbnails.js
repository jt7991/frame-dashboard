const fitThumbs = ['2048x2048f', '480x480f'];

migrate(app => {
  const photos = app.findCollectionByNameOrId('photos');
  const image = photos.fields.getByName('image');
  image.thumbs = [...new Set([...image.thumbs, ...fitThumbs])];
  app.save(photos);
}, app => {
  const photos = app.findCollectionByNameOrId('photos');
  const image = photos.fields.getByName('image');
  image.thumbs = image.thumbs.filter(thumb => !fitThumbs.includes(thumb));
  app.save(photos);
});
