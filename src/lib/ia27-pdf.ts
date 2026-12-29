// Builds a self-contained A4 PDF with browser-rendered text (including local fonts).
// No user information is transmitted; raster pages are not text-searchable.
export type ReportSection={heading:string;rows:string[][]};
export type JpegPage={bytes:Uint8Array;width:number;height:number};
export function buildPdfFromJpegs(pages:JpegPage[]):Uint8Array{
 if(!pages.length)throw Error('No report pages.');
 const enc=new TextEncoder(),parts:Uint8Array[]=[],offsets:number[]=[0];let length=0;
 const push=(v:string|Uint8Array)=>{const a=typeof v==='string'?enc.encode(v):v;parts.push(a);length+=a.length};
 const object=(id:number,body:string)=>{offsets[id]=length;push(id+' 0 obj\n'+body+'\nendobj\n')};
 push('%PDF-1.4\n%\xC2\xA5\xC2\xA9\n');
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');
 object(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 for(let i=0;i<pages.length;i++){
  const p=pages[i],id=3+i*3;
  if(!p.bytes.length||p.width<=0||p.height<=0)throw Error('Invalid PDF page image.');
  object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /PageImage '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
  offsets[id+1]=length;push((id+1)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+p.width+' /Height '+p.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+p.bytes.length+' >>\nstream\n');push(p.bytes);push('\nendstream\nendobj\n');
  const content='q\n595 0 0 842 0 0 cm\n/PageImage Do\nQ\n';
  object(id+2,'<< /Length '+enc.encode(content).length+' >>\nstream\n'+content+'endstream');
 }
 const start=length;push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(let i=1;i<offsets.length;i++)push(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 const out=new Uint8Array(length);let cursor=0;for(const p of parts){out.set(p,cursor);cursor+=p.length;}return out;
}
export async function downloadIA27Pdf(title:string,period:string,sections:ReportSection[],filename:string){
 const width=1240,height=1754,margin=86,bottom=height-105;
 const canvases:HTMLCanvasElement[]=[];let canvas:HTMLCanvasElement,ctx:CanvasRenderingContext2D,y=0;
 const newPage=()=>{canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;ctx=canvas.getContext('2d')!;if(!ctx)throw Error('PDF canvas unavailable.');canvases.push(canvas);ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.fillStyle='#12314D';ctx.fillRect(0,0,width,185);ctx.fillStyle='#fff';ctx.font='bold 34px Arial, sans-serif';ctx.fillText('AuditNexa · Internal Audit 2027',margin,65);ctx.font='26px Arial, sans-serif';ctx.fillText(title.slice(0,65),margin,111);ctx.font='21px Arial, sans-serif';ctx.fillText('Reporting period: '+period+'  |  Page '+canvases.length,margin,150);y=225;};
 const ensure=(n:number)=>{if(y+n>bottom)newPage();};
 const wrap=(text:string,max:number,font:string)=>{ctx.font=font;const rows:string[]=[];let line='';for(const word of String(text).replace(/[\r\n]+/g,' ').split(/\s+/)){const next=line?line+' '+word:word;if(ctx.measureText(next).width>max&&line){rows.push(line);line='';}if(ctx.measureText(word).width>max){for(const ch of word){if(ctx.measureText(line+ch).width>max){rows.push(line);line='';}line+=ch;}}else line=line?line+' '+word:word;}if(line)rows.push(line);return rows.length?rows:['—'];};
 newPage();
 for(const section of sections){
  ensure(80);ctx.fillStyle='#E9F0F6';ctx.fillRect(margin,y-9,width-2*margin,48);ctx.fillStyle='#12314D';ctx.font='bold 26px Arial, sans-serif';ctx.fillText(section.heading.slice(0,80),margin+16,y+22);y+=65;
  if(!section.rows.length){ctx.font='22px Arial, sans-serif';ctx.fillStyle='#637083';ctx.fillText('No records for this selection.',margin+16,y+10);y+=44;}
  for(const row of section.rows){
   const lines=row.flatMap((v,i)=>wrap(v,width-2*margin-32,i===0?'bold 23px Arial, sans-serif':'21px Arial, sans-serif').map(s=>({s,bold:i===0})));
   ensure(46);
   for(const l of lines){ensure(34);ctx.fillStyle=l.bold?'#12314D':'#333E4B';ctx.font=l.bold?'bold 23px Arial, sans-serif':'21px Arial, sans-serif';ctx.fillText(l.s,margin+16,y+15);y+=32;}
   ctx.fillStyle='#DCE3EA';ctx.fillRect(margin,y+5,width-2*margin,2);y+=24;
  }
 }
 const images:JpegPage[]=[];for(let i=0;i<canvases.length;i++){const c=canvases[i],g=c.getContext('2d')!;g.fillStyle='#637083';g.font='18px Arial, sans-serif';g.fillText('Internal audit · Confidential · Source records scoped to the current account',margin,height-47);g.fillText((i+1)+' / '+canvases.length,width-margin-85,height-47);const blob=await new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PDF image generation failed')),'image/jpeg',0.82));images.push({bytes:new Uint8Array(await blob.arrayBuffer()),width,height});}
 const bytes=buildPdfFromJpegs(images),blob=new Blob([bytes.buffer as ArrayBuffer],{type:'application/pdf'}),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
