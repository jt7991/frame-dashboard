import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cornerWeb} from '../src/lib/corner-web.ts';

test('web silk and contrasting backing use identical complete geometry',()=>{
 const paths=[...cornerWeb.matchAll(/<path d="([^"]+)"/g)].map(match=>match[1]);
 assert.equal(paths.length,4);
 assert.equal(paths[0],paths[2]);assert.equal(paths[1],paths[3]);
 assert.equal((paths[0].match(/M/g)||[]).length,8);
 assert.equal((paths[1].match(/M/g)||[]).length,7);
 assert.equal((paths[1].match(/Q/g)||[]).length,49);
 assert.doesNotMatch(cornerWeb,/NaN|Infinity/);
});
test('corner webs stay decorative and cheap to render',()=>{
 assert.match(cornerWeb,/aria-hidden="true"/);
 assert.match(cornerWeb,/class="web-outline"[^>]*stroke-width="5"/);
 assert.match(cornerWeb,/class="web-silk"[^>]*stroke-width="1.9"/);
 assert.doesNotMatch(cornerWeb,/<filter|<animate|<image|\bid=|\bhref=/);
});
