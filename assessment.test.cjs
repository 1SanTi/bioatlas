// 在项目目录运行 node --test assessment.test.cjs，无需网络、额外依赖或模型密钥。
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const B = require('./assessment-book.js');

function setup() {
  const g = B.classroom('测试班','七年级');
  g.students = B.parseRoster('001 林同学\n002 吴同学').students;
  const j = B.job('练习',g);
  j.items = [B.question({kind:'text',prompt:'1000 千克等于几吨？',ref:'1 吨',max:4})];
  return {g,j,book:{classes:[g],jobs:[j]}};
}

test('名单保留前导零，同名和姓名学号冲突必须人工分配',()=>{
  const rows = B.parseRoster('学号\t姓名\n001\t甲\n002\t甲\n003\t乙').students;
  assert.equal(rows[0].number,'001');
  assert.equal(B.matchFile('甲.jpg',rows),'');
  assert.equal(B.matchFile('002_甲_正面.png',rows),rows[1].id);
  assert.equal(B.matchFile('003_甲.jpg',rows),'');
  assert.ok(B.parseRoster('001 丙',rows).errors.length);
});

test('数值、单位、小数和题号不混淆',()=>{
  const {j}=setup();
  const q=j.items[0];
  for (const value of ['1 吨','1.5 千克','0.75','2 千克 600 克']) {
    assert.equal(B.parseAnswers(value,j.items)[q.id],value);
  }
  assert.equal(B.parseAnswers('1. 1 吨',j.items)[q.id],'1 吨');
  const items = [B.question({ref:'A'}),B.question({ref:'B'}),q];
  const sub = B.submission('AC\n3. 1 吨');
  B.localGrade({items},sub);
  assert.equal(B.total({items},sub),6);
});

test('缺交和未复核答卷不进入分析，更新评分标准后撤回复核',()=>{
  const {j,book}=setup(), [sid,other]=j.roster;
  j.subs[sid]=B.submission('1 吨');
  B.localGrade(j,j.subs[sid]);
  assert.equal(B.stats(j).avg,null);
  j.subs[sid].reviewedAt=B.now();
  assert.equal(B.stats(j).avg,4);
  assert.equal(B.history(book,j.cid,sid)[0].rate,100);
  assert.deepEqual(B.history(book,j.cid,other),[]);
  B.replaceItems(j,[{...j.items[0],max:6}]);
  assert.equal(B.total(j,j.subs[sid]),6);
  assert.equal(B.stats(j).avg,null);
});

function model(result,requests) {
  const sandbox={window:{},BioBook:B,BioMedia:{},BioStore:{},URL,AbortController,setTimeout,clearTimeout,
    fetch:async(url,opts)=>{
      const body=JSON.parse(opts.body);
      requests.push({url,body});
      const text=JSON.stringify(result);
      return {ok:true,json:async()=>body.messages?{choices:[{message:{content:text}}]}:{output_text:text}};
    }};
  vm.runInNewContext(fs.readFileSync(__dirname+'/assessment-ai.js','utf8'),sandbox);
  return sandbox.window.BioAI;
}
const config={endpoint:'https://example.test/v1',model:'test',key:'fake',dims:['科学思维']};
test('兼容两种协议，提交评分标准和作答时不附加名单或班级',async()=>{
  for(const api of ['chat','responses']){
    const {j}=setup(), requests=[];
    const sub=B.submission('一吨');
    const ai=model({marks:[{n:1,answer:'一吨',score:4,note:'正确'}]},requests);
    await ai.grade({...config,api},j,sub);
    assert.equal(requests[0].url,config.endpoint+(api==='chat'?'/chat/completions':'/responses'));
    assert.doesNotMatch(JSON.stringify(requests[0].body),/测试班|林同学|吴同学|fake/);
    assert.equal(B.total(j,sub),4);
    assert.equal(B.status(j,sub),'review');
    sub.reviewedAt=B.now();
    await ai.grade(config,j,sub);
    assert.equal(requests.length,1);
  }
});
test('不接受异常题号、重复结果、越界分数，也不覆盖教师评分',async()=>{
  const {j}=setup(), sub=B.submission('一吨'), good={n:1,answer:'一吨',score:4};
  for(const marks of [[{...good,score:5}],[good,good],[{...good,n:0}],[{...good,score:-1}]]){
    await assert.rejects(model({marks},[]).grade(config,j,sub));
    assert.deepEqual(sub.marks,{});
  }
  const requests=[];
  sub.marks[j.items[0].id]={answer:'一吨',score:3,source:'教师'};
  await model({marks:[good]},requests).grade(config,j,sub);
  assert.equal(requests.length,0);
  assert.equal(B.total(j,sub),3);
});
