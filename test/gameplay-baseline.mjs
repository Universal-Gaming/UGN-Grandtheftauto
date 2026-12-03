// Keep the original regression unchanged; support installed Chromium Edge on Windows.
import {existsSync} from 'node:fs';
import {chromium} from 'playwright-core';
if(process.platform==='win32'&&!existsSync(chromium.executablePath())){const launch=chromium.launch.bind(chromium);chromium.launch=options=>launch({...options,channel:'msedge'});}
await import('./original.mjs');
