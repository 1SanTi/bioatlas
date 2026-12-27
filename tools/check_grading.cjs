// Run with Playwright installed and the site served locally. Uses a fresh Edge profile and mock requests.
﻿const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'msedge'}),p=await b.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'});
const base=(process.argv[2]||'http://127.0.0.1:8175/')+'assessment.html#/';
const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});p.setDefaultTimeout(15000);
p.on('dialog',d=>d.accept());
const act=a=>p.locator('[data-do="'+a+'"]:visible').first().click(),fill=(name,v)=>p.locator('[name="'+name+'"]:visible').first().fill(v);
try{
await p.goto(base+'home');await p.waitForSelector('.welcome');
const [jid,...ids]=await p.evaluate(async()=>{
const B=BioBook,g=B.classroom('Class','Grade'),list=[1,2,3,4,5,6,7].map(i=>({name:'Demo'+i,number:'00'+i,id:B.id()}));g.students=list;
const j=B.job('Trial',g);j.items=[B.question({kind:'text',prompt:'Sample',ref:'yes',max:2})];
await BioStore.change(B.empty(),b=>{b.classes.push(g);b.jobs.push(j)});
BioAI.save({endpoint:'https://mock.example/v1',model:'mock',api:'chat',dims:[],auto:true,key:'mock'});
return [j.id,...j.roster];
});
let pending=0,peak=0,n=0;const jobs=[];
await p.route('https://mock.example/**',async r=>{
 const id=++n;pending++;peak=Math.max(peak,pending);
 console.log('request',id);
 await new Promise(resolve=>jobs.push(resolve));pending--;
 if(id===2)return r.fulfill({status:503,json:{error:{message:'test'}}});
 return r.fulfill({json:{choices:[{message:{content:JSON.stringify({marks:[{n:1,answer:'yes',score:2,note:'OK'}]})}}]}}).catch(()=>{});
});
const tick=async(count)=>{for(let i=0;i<60&&n<count;i++)await p.waitForTimeout(90);assert.ok(n>=count,'no request #'+count)};
const upload=async(idx,v)=>{await p.locator('[data-do="upload"][data-val="'+jid+'/'+ids[idx]+'"]').click();await fill('text',v);await p.click('#modal [type=submit]');await p.waitForSelector('#modal',{state:'hidden'})};
await p.reload();await p.goto(base+'job/'+jid); await p.waitForSelector('.student-card');
await upload(0,'1. yes');
await tick(1);
assert.equal(await p.locator('#busy[open]').count(),0);
await p.locator('.student-card').nth(1).locator('[data-do=upload]').click();await p.setInputFiles('#upload-files',[2,3,4].map(i=>({name:'00'+i+'.txt',mimeType:'text/plain',buffer:Buffer.from('1. yes')})));
await act('switch-batch');await p.click('#modal [type=submit]');await tick(2);assert.equal(n,2);
console.log(await p.innerText('#grading-progress'));
await p.click('[href="#/grading"]');await p.waitForSelector('table');
jobs[0]();jobs[1]();await tick(4);
await p.goto(base+'job/'+jid);
await p.waitForSelector('.student-card'); await p.fill('#filter','Demo2');
jobs[2]();jobs[3]();await p.waitForSelector('#grading-progress',{state:'hidden'});
assert.equal(await p.inputValue('#filter'),'Demo2');assert.equal(peak,2);assert.equal(await p.locator('.student-card').count(),1);
await act('retry-grade');await tick(5);jobs[4]();await p.waitForSelector('#grading-progress',{state:'hidden'});
await p.fill('#filter','');assert.equal(await p.locator('.student-card.review').count(),4);
await upload(4,'1. no');await tick(6);
await p.click('[href="#/review/'+jid+'/'+ids[4]+'"]');await fill('answer','teacher');await fill('score','1');jobs[5]();
await act('save-review');await p.waitForTimeout(130);assert.equal(await p.inputValue('[name=answer]'),'teacher');assert.equal(await p.inputValue('[name=score]'),'1');
await p.goto(base+'job/'+jid);await upload(5,'1. no');await tick(7);await act('stop-queue');jobs[6]();
await p.waitForSelector('#grading-progress',{state:'hidden'});
await p.locator('[data-do="upload"][data-val="'+jid+'/'+ids[6]+'"]').click();
const pic=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=1450;c.height=1860;c.getContext('2d').fillRect(12,12,900,920);return c.toDataURL().split(',')[1]});
await p.setInputFiles('#upload-files',[1,2,3,4].map(i=>({name:'test'+i+'.png',mimeType:'image/png',buffer:Buffer.from(pic,'base64')})));await p.click('#modal [type=submit]');await tick(8);jobs[7]();await p.waitForSelector('#grading-progress',{state:'hidden'});
await p.click('[href="#/review/'+jid+'/'+ids[6]+'"]');await p.waitForSelector('.sheet-view canvas');await p.waitForTimeout(300);
console.log('viewer',await p.locator('#original').boundingBox());
assert.equal(await p.locator('.review-files[open]').count(),0);
await p.click('[aria-label="放大"]');assert.equal(await p.locator('[data-do=zoom][data-val="0"]').innerText(),'150%');
const r=await p.locator('#original').boundingBox(),x=r.x+280,y=r.y+200;
await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-120,y-110,{steps:7});await p.mouse.up();
const pos=await p.locator('#original').evaluate(el=>[el.scrollLeft,el.scrollTop]);console.log('drag',pos);assert.ok(pos[0]>80&&pos[1]>80);
await p.mouse.dblclick(x,y);assert.equal(await p.locator('[data-do=zoom][data-val="0"]').innerText(),'200%');
await p.keyboard.down('Control');await p.mouse.wheel(0,100);await p.keyboard.up('Control');await p.waitForTimeout(200);
assert.equal(await p.locator('[data-do=zoom][data-val="0"]').innerText(),'175%');
await p.click('[aria-label="适合宽度"]');assert.equal(await p.locator('[data-do=zoom][data-val="0"]').innerText(),'100%');
await p.setViewportSize({width:390,height:824});await p.waitForTimeout(250); console.log('mobile viewer',await p.locator('#original').boundingBox());
assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=390));
assert.deepEqual(errors,[]);console.log('Passed');
}catch(e){console.log(e,p.url(),(await p.locator('body').innerText()).slice(-650));process.exitCode=1}
await b.close()})()
