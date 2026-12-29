import fs from 'node:fs';import {paftaBul} from '../js/statik/paftalar.js';
const f=JSON.parse(fs.readFileSync(process.argv[2]));for(const p of paftaBul(f))console.log(p.tur,p.kat,p.kot,p.olcek,p.kutu.map(v=>v.toFixed(1)).join(' '));
