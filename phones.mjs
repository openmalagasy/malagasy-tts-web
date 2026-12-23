// Browser adaptation of the OpenMalagasy stress and pronunciation rules.
const databases = new Map();
const vowels = /[aà][iìyỳoò]|[oò][aàyỳ]|e[iìyỳ]|[aeioyôàìòỳ]/gu;
const plain = s => s.replace(/[àìòỳ]/gu, c => "aioy"["àìòỳ".indexOf(c)]);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function plan(line, timings, female, hybrid = false) {
  // Hybrid can render the same phone inventory for both voices.
  const full = female || hybrid;
  const rows = [];
  function add(p, ms, f, end=f) {
    const prev = rows.at(-1);
    if (prev?.p === p) { prev.ms += ms; prev.end=end; }
    else rows.push({p, ms, f, end});
  }
  const words = [...line.matchAll(/[abdefghijklmnoprstvyzàìòôỳŋ]+/gu)];
  for (const [k, match] of words.entries()) {
    const raw = match[0], w = plain(raw), start = match.index;
    const next = words[k+1], gap = line.slice(start+w.length, next?.index);
    const following = gap===" " && next ? plain(next[0]).replace(/^h+/,"") : "";
    const ns = [...raw.matchAll(vowels)];
    let accent = raw.search(/[àìòỳ]/u);
    if (accent<0) accent = ["manao","vaovao","ianao","anao"].includes(w) ? w.length-2 :
      w==="ahoana" ? 2 : ns[Math.max(0, ns.length-(/(ka|tra|na)$/.test(w)?3:2))]?.index ?? w.length;
    const high = ns.findIndex(n => n.index<=accent && n.index+n[0].length>accent);
    const pitch = Array.from(w, (_,i)=>timings[4*(start+i)+3]).sort((a,b)=>a-b);
    const hz = step => clamp(pitch[Math.floor(w.length/2)]*2**(step/12),75,340);
    const duration = i => {
      const j=4*(start+i)+2;
      return timings[j]+(j>2?timings[j-2]/2:0)+(j+4<timings.length?timings[j+2]/2:0);
    };
    if (w==="ny") {
      if (/^[aeioyô]/.test(following)) add("n'",68,hz(0));
      else if (/^[nm]/.test(following)) add("n",95,hz(0));
      else {add("n",46,hz(0));add(full?"I":"i",44,hz(0));}
    } else for(let i=0;i<w.length;) {
      const tail=w.slice(i), c=w[i], pair=tail.slice(0,2);
      if(c==="h"){i++;continue;}
      const index=ns.findIndex(n=>i<n.index+n[0].length);
      const onset=w.slice(index>0?ns[index-1].index+ns[index-1][0].length:0,ns[index]?.index);
      const shift=/(tr|ts|p|t|k|s)$/.test(onset)?-.5:/[bdgzjn]$/.test(onset)?.5:0;
      const tone=index===high?2:-1.5;
      const f=hz(tone+shift), end=hz(index===high-1?1:tone);
      let p=({y:"i",i:full?"i":"i:",o:"u",ô:"o"})[c]??c;
      let ms=clamp(duration(i),32,180);
      if (pair==="tr"||pair==="dr"||pair==="ts") {
        ms=clamp((ms+duration(i+1))*.78,54,145);
        if(tail.startsWith("tsi")){
          add("t",ms*.35,f);add("s",ms*.65,f);add("j",24,f);
          i+=raw[i+2]==="ì"||tail.startsWith("tsika")?2:3;continue;
        }
        add(pair==="dr"?"dZ":pair==="tr"||tail.startsWith("tsy")?"tS":"ts",ms,f);
        i+=2;continue;
      }
      if(c==="j"){add("t",ms*.45,f);add("z",ms*.65,f);i++;continue;}
      if(c==="k"&&i>0&&w.slice(i-1,i+2)==="ika"){
        add("k",ms*.68,f);add("j",ms*.32,f);i++;continue;
      }
      if(["oa","ey"].includes(pair)){
        add(pair==="oa"?"o":"e",clamp(ms+duration(i+1),90,220),f,end);i+=2;continue;
      }
      if(["ao","ay","ai","ei","oy"].includes(pair)&&!tail.startsWith("ika",1)){
        if(hybrid && pair==="ao") p="ɑ";
        if(hybrid && pair==="ay") p="æ";
        add(p,ms,f,end);add(pair==="ao"?(full?"w":"u"):pair==="ay"?(full?"I":"i"):"j",32,end);
        i+=2;continue;
      }
      if(c==="ŋ"||/^n[kg]/.test(tail))p=full?"N":"n";
      if(c==="r")ms=i?31:75;
      if(/[aeioyô]/.test(c)){
        if(i===accent)ms+=.1*(ms+(i?duration(i-1):0));
        if(i>accent && c==="a" && !w.slice(0,i+1).endsWith("ika")){
          ms*=.74;
          if(hybrid)p="ə";
          if(i===w.length-1){add(p,Math.max(28,ms*.6),hz(-6+shift),hz(-6));i++;continue;}
        }
        if(i>accent&&!tail.startsWith("ika")&&!/[aeioyô]/.test(w[i-1])){
          if(c==="o"){p=full?"w":"u";ms=24;}
          if((c==="y"&&tail.length===1)||(c==="i"&&tail.length>1)){p="j";ms=24;}
        }
      }
      add(p,ms,f,end);i++;
    }
    if(/[,;:]/.test(gap))add("_",90,hz(0));
  }
  return rows;
}

export async function synthesize(rows, voice, speed) {
  const db=voice==="female"?"pl1":"cz2";
  if(!databases.has(db))databases.set(db,fetch(new URL(`./${db}.bin`,import.meta.url))
    .then(r=>{if(!r.ok)throw Error(`Download failed: ${db}`);return r.arrayBuffer();})
    .catch(e=>{databases.delete(db);throw e;}));
  const [{default:create},data]=await Promise.all([import("./mbrola.mjs"),databases.get(db)]);
  const m=await create({locateFile:name=>new URL(name,import.meta.url).href});
  const script=rows.map(({p,ms,f,end})=>`${p} ${Math.round(ms/speed)} 10 ${Math.round(f)} 85 ${Math.round(end)}`).join("\n");
  m.FS.writeFile(db,new Uint8Array(data));
  m.FS.writeFile("speech.pho",`_ 70\n${script}\n_ 180\n`);
  const status=m.callMain(["-e","-v","0.65",db,"speech.pho","out.wav"]);
  if(status)throw Error(`MBROLA: ${status}`);
  const bytes=m.FS.readFile("out.wav");
  if(bytes.length<=44)throw Error("MBROLA: empty audio");
  return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
}
