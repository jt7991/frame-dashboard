import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
const dest='pb_hooks/lib/calendar-vendor';
await mkdir(dest,{recursive:true});
await copyFile('node_modules/moment/min/moment.min.js',dest+'/moment.js');
const timezone=await readFile('node_modules/moment-timezone/builds/moment-timezone-with-data.min.js','utf8');
await writeFile(dest+'/timezone.js',timezone.replace('require("moment")','require("./moment.js")'));
await copyFile('node_modules/moment/LICENSE',dest+'/MOMENT_LICENSE');
await copyFile('node_modules/moment-timezone/LICENSE',dest+'/TIMEZONE_LICENSE');
console.log('Vendored full Moment timezone database; backend only.');
