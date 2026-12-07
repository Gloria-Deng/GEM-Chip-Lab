import { bindActions } from './actions.js';
import { Logic } from '../engine/logic.js';
import { studyCourse } from '../lessons/beginner-course.js';
import { openCoreRefs } from '../lessons/open-cores.js';
import { CircuitCourse } from '../lessons/circuit-course.js';
import { LessonHints } from '../lessons/lesson-hints.js';
import { Bench } from './bench.js';
import { DragParts } from './drag-parts.js';
import { Decoder } from './decoder.js';
import { Experiments } from './experiments.js';
import { PairGuide } from './pair-guide.js';
import { Sandbox } from './sandbox.js';
import { Wiring } from './wiring.js';
import { session } from './session.js';
import './experiments-rv.js';
import './experiments-performance.js';

const chapters=[
  ['bits','从灯到数字','拨一盏灯，再用两张点卡数出 1、2、3。','01','bit'],
  ['logic','组合逻辑','连接逻辑门，造出全加器和多路选择器。','02','gates'],
  ['state','时钟与状态','沿着时钟边沿跟踪寄存器和程序计数器。','03','wave'],
  ['cpu','第一颗处理器','给运算单元接上控制信号，执行第一条指令。','04','chip'],
  ['asm','RISC-V 指令','操作寄存器和内存，用分支改变执行顺序。','05','code'],
  ['program','程序与调试','遍历数组、调用函数，调通数列求和。','06','stack'],
  ['pipeline','五级流水线','逐拍观察数据依赖、转发、停顿与分支。','07','pipe'],
  ['perf','缓存与性能','查看缓存命中，比较周期数和实际执行时间。','08','cache'],
  ['cores','走进开源处理器','从教学核读到香山，跟踪真实设计的发射与提交。','09','core']
];
const lessons=studyCourse;
const h=Bench.html,app=document.getElementById('app'),key='xintu.rv32.study.v1';
const empty=()=>({done:{},drafts:{},parts:{},choices:{},last:'first-bit',trace:[],sandbox:null});
let state;
try{state=Object.assign(empty(),JSON.parse(localStorage.getItem(key))||{});}catch{state=empty();}
session.lastRVTrace=state.trace;
session.lastRVTraceInfo=state.traceInfo;
session.sandboxStorage={get:()=>state.sandbox,set:v=>{state.sandbox=v;persist();},parts:()=>state.parts,hardware:()=>hardware};
let lesson=null,reviewOrigin=null,feedback=null,hints=0,shownSolution=false,storeIssue=false;
function persist(){try{localStorage.setItem(key,JSON.stringify(state));}catch{storeIssue=true;}}
const currentDraft=()=>{
  if(!lesson)return {};
  const saved=state.drafts[lesson.id]??{};
  const draft={control:lesson.presetControl,...lesson.startingCircuit,...saved};
  if(CircuitCourse.practice(lesson,saved))Object.assign(draft,CircuitCourse.seed(lesson),{input:lesson.inputs.map(()=>0)},saved.wirePractice,{boardMode:'practice'});
  if(PairGuide.matches(lesson))draft.nodes=PairGuide.layout(draft);
  return draft;
};
let hardware=Logic.hardware(state.parts);
session.labContext=()=>({l:lesson,d:currentDraft(),hardware,overrides:state.choices});
session.rememberTrace=trace=>{
  const hasStop=trace.at(-1)?.op==='ebreak';
  state.traceInfo={length:trace.length-Number(hasStop),hasStop};
  state.trace=trace.slice(0,13).map(({op,rd,rs1,rs2,taken,text,pc})=>({op,rd,rs1,rs2,taken,text,pc}));
  session.lastRVTrace=state.trace;session.lastRVTraceInfo=state.traceInfo;persist();
};
function clearMark(){
  feedback=null;
  const el=document.querySelector('#submit-result');if(el)el.innerHTML='';
}
session.saveDraftOnly=(changes,{keepResult=false}={})=>{
  if(!lesson)return;
  const saved=state.drafts[lesson.id]??={};
  if(CircuitCourse.practice(lesson,saved)&&('nodes' in changes||'outputs' in changes||'input' in changes)){
    Object.assign(saved.wirePractice??={},changes);
  }else Object.assign(saved,changes);
  if(!keepResult)clearMark();
  persist();
  if(hints&&!hasBoardHint())showHints();
};
session.setLabDraft=(changes,options)=>{session.saveDraftOnly(changes,options);session.refreshBench();};
const list=id=>lessons.filter(l=>l.chapter===id);
const chap=id=>chapters.find(c=>c[0]===id);
const firstOpen=()=>lessons.find(l=>!state.done[l.id])||lessons[0];
function introduceNewLessons(){
  if(state.courseEdition==='small-steps')return;
  const lastIndex=lessons.findIndex(l=>l.id===state.last);
  const missing=lessons.slice(0,lastIndex).find(l=>!state.done[l.id]);
  if(missing)state.last=missing.id;
  state.courseEdition='small-steps';
}
introduceNewLessons();persist();
function resume(){const last=lessons.find(l=>l.id===state.last);return last&&!state.done[last.id]?last:firstOpen();}
const total=()=>lessons.filter(l=>state.done[l.id]).length;
const jump=id=>'#lab/'+id;
const reviewLink=id=>jump(id)+'?from='+encodeURIComponent(lesson.id);
const num=n=>String(n).padStart(2,'0');
function icon(id){
  const groups={
    bit:[0,1,4,5,8,9,12,13],gates:[0,1,4,6,7,8,10,12,13],wave:[2,3,6,8,9,10,12],
    chip:[1,2,4,5,6,7,8,9,10,11,13,14],code:[1,3,4,6,9,11,12,14],
    stack:[1,2,4,7,9,10,12,15],pipe:[0,1,5,6,10,11,15],
    cache:[0,1,2,4,5,6,8,9,10,12,13,14],core:[1,2,4,7,8,10,11,13,14]
  };
  return '<span class="pixel" aria-hidden="true">'+Array.from({length:16},(_,i)=>'<i class="'+((groups[id]||[]).includes(i)?'on':'')+'"></i>').join('')+'</span>';
}
function map(){
  const next=resume(),c=chap(next.chapter),done=total();
  const cards=chapters.filter(ch=>list(ch[0]).length).map(ch=>{
    const ls=list(ch[0]),n=ls.filter(l=>state.done[l.id]).length,allDone=n===ls.length;
    return '<details class="chaptercard'+(allDone?' completed':'')+'" id="ch-'+ch[0]+'"><summary><div class="cardtop">'+icon(ch[4])+'<span>单元 '+ch[3]+'</span><span class="cardcount">'+(allDone?'✓ ':'')+n+' / '+ls.length+'</span></div><h3>'+ch[1]+'</h3><p>'+ch[2]+'</p><div class="cardbottom"><span class="meter"><i style="width:'+n/ls.length*100+'%"></i></span><b aria-hidden="true">⌄</b></div></summary><div class="chapterlist">'+ls.map((l,i)=>'<a href="'+jump(l.id)+'"><span>'+num(i+1)+'</span>'+h(l.title)+'<b>'+(state.done[l.id]?'✓':'→')+'</b></a>').join('')+'</div></details>';
  }).join('');
  const hwStatus='<div class="hwstatus"><span>自造 CPU 部件</span><a href="'+jump('full-adder')+'">全加器 '+(state.parts['full-adder']?'✓ 已接入':'待接')+'</a><a href="'+jump('mux')+'">选择器 '+(state.parts.mux?'✓ 已接入':'待接')+'</a><a class="sandboxlink" href="#sandbox">自由沙盒 ↗</a></div>';
  const banner=done===lessons.length?'<section class="complete-banner" role="status"><strong>🎉 恭喜！已通关全部 '+lessons.length+' 关</strong><p>你已经亲手从一盏灯搭到了五级流水线与开源处理器模型。可以打开 <a href="#sandbox">自由实验沙盒</a> 任意设计电路与编写 RISC-V 程序。</p></section>':'';
  app.innerHTML='<div class="wrap"><section class="hero"><div class="herotext"><div class="eyeline"><i></i>数字电路 × RISC-V</div><h1>从逻辑门<br>到<span>流水线</span></h1><p>接出你的第一个加法器，运行自己写的程序，再逐拍观察处理器怎样工作。</p><a class="btn herocta" href="'+jump(next.id)+'">'+(done||Object.keys(state.drafts).length?'继续学习':'开始第一关')+' <b>→</b></a></div><div class="heroart"><img src="assets/chip-package.webp" width="1536" height="1024" alt="蓝色电路板上的芯片封装，四边的银色引脚逐一焊在板上，外壳左下角有标记第 1 脚的小圆点。"></div></section><section class="progresspanel"><div class="progressname"><span class="statdot"></span><b>我的学习进度</b></div><div class="meter"><i style="width:'+done/lessons.length*100+'%"></i></div><strong>'+done+' <small>/ '+lessons.length+' 关</small></strong><a href="'+jump(next.id)+'">'+(done===lessons.length?'重新练习':'接下来')+' · '+h(next.title)+' →</a>'+hwStatus+'</section>'+banner+'<div class="sectionhead"><div><h2>学习单元</h2></div><p>'+chapters.filter(ch=>list(ch[0]).length).length+' 个单元，可按顺序学习或直接选关</p></div><div class="cards">'+cards+'</div></div>';
  if(done||Object.keys(state.drafts).length){
    document.querySelector('.herocta').insertAdjacentHTML('afterend','<a class="restart-lamps" href="'+jump('lamp-right')+'">重新练“两张点卡”</a>');
  }
}
const mappings={bits:['f/3','F3 数字逻辑电路基础'],logic:['f/3','F3 数字逻辑电路基础'],state:['f/4','F4 计算机系统的状态机模型'],cpu:['e/5','E5 功能完备的迷你 RISC-V 处理器'],asm:['d/3','D3 RISC-V 指令集'],program:['d/4','D4 程序的机器级表示'],pipeline:['b/4','B4 流水线处理器'],perf:['b/3','B3 性能优化和简易缓存']};
function reading(c){
  const pair=mappings[c];if(!pair)return '';
  return '<p class="source"><b>一生一芯 v26.07</b>　'+pair[1]+'　<a target="_blank" rel="noreferrer" href="https://ysyx.oscc.cc/docs/2607/'+pair[0]+'.html">讲义 ↗</a></p>';
}
const refs=l=>(l.refs||[]).map(r=>'<a class="ref" href="'+h(r.url)+'" target="_blank" rel="noreferrer">'+h(r.title)+' ↗</a>').join('');
function progressNav(c){
  const ls=list(c[0]);
  return '<aside class="sidebar"><a class="back" href="#map">← 学习地图</a><div class="sidecaption">单元 '+c[3]+'</div><h2>'+c[1]+'</h2><div class="sidelessons">'+ls.map((l,i)=>'<a class="'+(l.id===lesson.id?'active':'')+'" href="'+jump(l.id)+'"><span>'+num(i+1)+'</span><b>'+h(l.title)+'</b>'+(state.done[l.id]?'<em>✓</em>':'')+'</a>').join('')+'</div><a class="sideguide" href="#guide">学习手册 ↗</a></aside>';
}
function hardwareInfo(){
  const partNames={'full-adder':'全加器',mux:'选择器'};
  return '<details class="parts"><summary>查看本机使用的电路</summary><p>'+Object.keys(partNames).map(id=>'<a href="'+jump(id)+'">'+partNames[id]+'</a> · '+(state.parts[id]?'你的接线':'示范电路')).join('　')+'。通关后，CPU 用你的单比特电路逐位计算 32 位结果。已完成的指令控制也会用于运行汇编。</p></details>';
}
function stepGuide(l){
  const example=l.worked??(l.type==='number'?'':l.example);
  const target=lessons.find(v=>v.id===l.review);
  return '<section class="stepguide" aria-label="这一关怎么接着学"><div class="stepintro"><span>'+h(l.prior)+'</span> '+h(l.next)+'</div>'+
    (example?'<details class="worked"><summary>先看一个例子</summary><p>'+h(example)+'</p></details>':'')+
    (target?'<a class="recall" href="'+reviewLink(target.id)+'">想不起来？回看「'+h(target.title)+'」</a>':'')+'</section>';
}
function learningSequence(){
  return '<section class="studysequence"><h2>每一关接着学什么</h2><p>展开一个单元，可以从刚会的操作找到下一步，也可以回到任意练习。</p>'+
    chapters.map(c=>'<details><summary>'+h(c[1])+' · '+list(c[0]).length+' 关</summary><ol>'+list(c[0]).map(l=>'<li><a href="'+jump(l.id)+'">'+h(l.title)+'</a><p>'+h(l.prior)+' '+h(l.next)+'</p></li>').join('')+'</ol></details>').join('')+'</section>';
}
function lab(){
  const c=chap(lesson.chapter),i=lessons.indexOf(lesson);
  app.innerHTML='<div class="wrap labshell">'+progressNav(c)+'<article class="lessonbody"><div class="crumb"><a href="#map">学习地图</a> / '+c[1]+' / 第 '+num(i+1)+' 关</div><div class="lessonhead"><h1>'+h(lesson.title)+'</h1><span>'+num(i+1)+' <small>/ '+lessons.length+'</small></span></div><div class="brief"><b>过关目标</b><p>'+h(lesson.goal)+'</p></div><div class="teach">'+h(lesson.lesson)+'</div><section class="work"><div class="workbar"><span class="instrument"></span><h2>实验台</h2><span class="labtype">'+({bits:'输入与输出',circuit:'逻辑门接线',wave:'时序推演',number:'推演与计算',asm:'RV32I 执行器',datapath:'CPU 数据通路','pipeline-lab':'流水线排程','cache-lab':'缓存访问','clock-lab':'性能比较'}[lesson.type]||'交互实验')+'</span></div><div id="bench"></div></section><div id="hints"></div><div class="submitrow"><button class="btn primary" data-click="study-submit">检查并通关 →</button><button class="btn" id="hint-btn" data-click="study-hint">给我一步提示</button></div><div id="submit-result" aria-live="polite"></div><div class="connections"><h3>与后面实验的联系</h3><p>'+h(lesson.bridge)+'</p>'+refs(lesson)+reading(lesson.chapter)+(['cpu','asm','program'].includes(lesson.chapter)?hardwareInfo():'')+'</div><div class="prevnext">'+(i?'<a href="'+jump(lessons[i-1].id)+'">← 上一关</a>':'<span></span>')+(state.done[lesson.id]&&i<lessons.length-1?'<a href="'+jump(lessons[i+1].id)+'">下一关 →</a>':'<a href="#map">选择其他关卡 ↗</a>')+'</div></article></div>';
  session.refreshBench();showHints();showResult();
  document.querySelector('.brief').insertAdjacentHTML('beforebegin',stepGuide(lesson));
  if(reviewOrigin)document.querySelector('.crumb').insertAdjacentHTML('afterend','<a class="return-study" href="'+jump(reviewOrigin.id)+'">← 回到刚才的「'+h(reviewOrigin.title)+'」</a>');
  if(lesson.type==='choice')document.querySelector('.labtype').textContent='读题与选择';
  if(lesson.chapter==='bits'){
    const extra=document.querySelector('.connections');
    extra.innerHTML='<details><summary>这一步以后怎么用</summary><p>'+h(lesson.bridge)+'</p>'+reading(lesson.chapter)+'</details>';
  }
}
session.refreshBench=()=>{
  const bench=document.getElementById('bench');if(!lesson||!bench)return;
  const draft=currentDraft();
  if(CircuitCourse.hasPractice(lesson))document.querySelector('.teach').textContent=draft.boardMode==='practice'?lesson.lesson:'这是你的自由画布，可以拖入元件自行接线。点「回到分步练习」可以从已经接好的那部分继续，两张画布分别保存。';
  bench.innerHTML=Experiments.render(lesson,draft)+Bench.render(lesson,draft);
  Experiments.mount(bench,lesson,draft);
  if(Decoder.matches(lesson)){
    Decoder.mount(lesson,draft,hints>0);
    const guided=Decoder.guided(lesson,draft),page=Decoder.page(draft);
    document.querySelector('.submitrow .primary').textContent=guided&&page<5?'下一步 →':'检查并通关 →';
    showHints();
  }else if(lesson.type==='circuit'||lesson.type==='datapath')Wiring.mount(lesson,draft);
  if(hasBoardHint())Wiring.showPairHint(hints>0);
  if(lesson.type==='bits')DragParts.bindSwitches(bench,Bench.bit);
};
function hasBoardHint(){
  if(!lesson)return false;
  if(Decoder.matches(lesson))return Decoder.hasBoardHint(lesson,currentDraft())||!Decoder.guided(lesson,currentDraft());
  return CircuitCourse.matches(lesson)||PairGuide.matches(lesson)||lesson.type==='datapath';
}
function showHints(){
  const box=document.getElementById('hints');if(!box)return;
  if(hasBoardHint()){
    box.replaceChildren();
    document.getElementById('hint-btn').hidden=true;
    Wiring.showPairHint(hints>0);
    return;
  }
  const draft=currentDraft(),live=['bits','wave'].includes(lesson.type)||(lesson.id==='decoder'&&Decoder.guided(lesson,draft));
  const starterOpen=!!box.querySelector('details')?.open;
  const lines=hints?[LessonHints.next(lesson,draft)]:[];
  const solved=lesson.type==='choice'&&draft.choice===lesson.correct||lesson.type==='number'&&String(draft.number??'').trim()!==''&&Number(draft.number)===lesson.answer;
  if(!live&&!solved)lines.push(...lesson.hints.slice(1,hints));
  box.innerHTML=hints?'<div class="hintbox"><b>'+(live?'看当前这一步':'逐步提示')+'</b><ol>'+lines.map(t=>'<li>'+h(t)+'</li>').join('')+'</ol>'+(hints===lesson.hints.length&&lesson.solution?'<button class="btn" data-click="study-solution">'+(shownSolution?'收起':'查看')+'参考程序</button>'+(shownSolution?'<pre>'+h(lesson.solution)+'</pre>':''):'')+'</div>':'';
  if(hints&&lesson.type==='asm'&&draft.code!=null&&draft.code!==lesson.starter){
    box.firstElementChild.insertAdjacentHTML('beforeend','<details'+(starterOpen?' open':'')+'><summary>对照本关起步程序</summary><pre>'+h(lesson.starter)+'</pre></details>');
  }
  const b=document.getElementById('hint-btn');b.hidden=false;b.disabled=!live&&(solved&&hints>0||hints>=lesson.hints.length);b.textContent=hints?(live?'收起提示':'下一条提示（'+hints+'/'+lesson.hints.length+'）'):'给我一步提示';
}
function showResult(){
  const b=document.getElementById('submit-result');if(!b||!feedback)return;
  const next=lessons[lessons.indexOf(lesson)+1];
  b.innerHTML='<div class="feedback '+(feedback.ok?'success':'error')+'"><strong>'+(feedback.ok?'✓ 已通关':'再试一次')+'</strong><p>'+h(feedback.message)+'</p>'+(feedback.ok?'<a class="btn primary" href="'+(next?jump(next.id):'#map')+'">'+(next?'进入下一关 · '+h(next.title):'返回学习地图')+' →</a>':'')+'</div>';
  if(!feedback.ok){
    const review=lessons.find(l=>l.id===lesson.review);
    if(review)b.querySelector('.feedback').insertAdjacentHTML('beforeend','<a href="'+reviewLink(review.id)+'">先回看「'+h(review.title)+'」</a>');
  }
}
function submit(){
  const draft=currentDraft();
  feedback=Bench.check(lesson,draft);
  if(feedback.ok&&Decoder.guided(lesson,draft)&&Decoder.page(draft)<5){
    hints=0;
    session.setLabDraft({walk:{...draft.walk,page:Decoder.page(draft)+1}});
    return;
  }
  if(feedback.ok){
    state.done[lesson.id]=true;
    if(['full-adder','mux'].includes(lesson.id)){state.parts[lesson.id]=structuredClone({nodes:draft.nodes,outputs:draft.outputs});hardware=Logic.hardware(state.parts);}
    if(lesson.type==='datapath')state.choices[lesson.instruction]=[...currentDraft().control];
    persist();lab();
    document.querySelector('#submit-result .btn.primary')?.focus({preventScroll:true});
    document.getElementById('submit-result')?.scrollIntoView({block:'nearest'});
  }else showResult();
}
const manual=[
  ['算术','add / sub / addi','add a0, a1, a2','把两个寄存器相加。addi 的第三项是有符号 12 位常数。'],
  ['位运算','and / or / xor / andi / ori / xori','andi a0, a0, 15','逐位逻辑运算，例子保留最低四位。'],
  ['移位与比较','sll / srl / sra / slli / srli / srai / slt / sltu / slti / sltiu','srai a0, a0, 1','算术右移保留符号，逻辑右移补零。比较结果为 0 或 1，u 表示按无符号数比较。'],
  ['访问内存','lb / lbu / lh / lhu / lw / sb / sh / sw','lw a0, 4(sp)','有效地址为基址加字节偏移。b、h、w 分别访问 1、2、4 字节。'],
  ['条件分支','beq / bne / blt / bge / bltu / bgeu','bne a0, zero, loop','相等、不等、小于、大于等于时跳转。目标可写成标签。'],
  ['函数与跳转','jal / jalr','jal ra, fn　或　jalr zero, 0(ra)','调用把下一条地址存入 ra。返回时跳到 ra 保存的地址。'],
  ['高位常数','lui / auipc','lui a0, 0x12345','lui 把常数放到高 20 位。auipc 将高位常数加到当前 PC。'],
  ['常用伪指令','li / mv / neg / not / j / ret / nop / beqz / bnez','li a0, 0x12345\nbeqz a0, done','li 支持任意 32 位整数（超出 12 位时自动拆成 lui + addi）；beqz/bnez 与 x0 比较；ret 等价于 jalr zero, 0(ra)。'],
  ['顺序与环境','fence / ebreak / ecall','ebreak','本实验用 ebreak 停止。单核、顺序内存模型下 fence 不改变可见数据。ecall 报告环境调用，实验机没有操作系统。']
];
function guide(){
  const refs=(openCoreRefs||[]).map(r=>'<div class="readingcard"><h3>'+h(r.name)+'</h3><p>'+h(r.desc)+'</p><a href="'+h(r.url)+'" target="_blank" rel="noreferrer">项目或文档 ↗</a>　<a href="'+h(r.source)+'" target="_blank" rel="noreferrer">'+h(r.sourceTitle)+' ↗</a></div>').join('');
  app.innerHTML='<div class="wrap handbook"><a class="back" href="#map">← 学习地图</a><h1>学习手册</h1><p class="guidelead">按需查阅指令、操作快捷键、实验约定和对应讲义。也可前往 <a href="#sandbox">自由实验沙盒</a> 自由搭建电路或联调流水线。</p><section><h2>怎样学这一课</h2><p>先读过关目标，再动手预测。接线题同时支持拖拽和「点击起点 → 点击终点」连线，按 Delete 键可删除选中的门或拔线；汇编编辑器支持 Tab 缩进、Ctrl+Enter 运行与 Shift+Enter 单步执行。</p><p>做完全加器与选择器后，程序会把它们装入 CPU。运行过汇编程序，再到五级流水线单元选择“分析我运行的程序”，或在 <a href="#sandbox">自由沙盒</a> 实时对比开启/关闭转发的流水线排程。</p></section><section><h2>RV32I 指令速查</h2><p>寄存器 x0 固定为 0。x1 / ra 保存返回地址，x2 / sp 用作栈指针，x10 / a0 常用于参数和返回值。本机分开存放程序和 64 KiB 数据，支持自然对齐的访问，按小端顺序存放字节。</p><div class="manual">'+manual.map(([title,ops,sample,desc])=>'<details><summary>'+title+' <small>'+ops+'</small></summary><pre>'+h(sample)+'</pre><p>'+desc+'</p></details>').join('')+'</div><a href="https://docs.riscv.org/reference/isa/unpriv/rv32.html" target="_blank" rel="noreferrer">RISC-V 官方规范 ↗</a></section><section><h2>对照公开课程与处理器</h2><p>关卡顺序参考《一生一芯》v26.07 的 F3–F5、E5、D3–D4、B2–B4。游戏使用原创练习，模型的指令宽度、缓存结构和时序条件在相应关卡内给出。</p><div class="readinggrid">'+refs+'</div><p><a href="https://ysyx.oscc.cc/docs/" target="_blank" rel="noreferrer">一生一芯课程主页 ↗</a>　<a href="https://github.com/mortbopet/Ripes" target="_blank" rel="noreferrer">Ripes 图形化处理器模拟器 ↗</a></p></section><section><h2>保存学习进度</h2><p>本机自动保存接线、代码、沙盒与通关记录。更换浏览器或移动游戏目录前，可以导出一份学习进度。</p><div class="tools"><button class="btn" data-click="study-backup">导出进度</button><label class="btn">导入进度<input type="file" accept=".xintu" hidden data-change="study-restore"></label></div><p id="backup-msg" role="status">'+(storeIssue?'当前浏览器无法自动保存，请导出进度。':'')+'</p></section></div>';
}
function backup(){
  const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify({kind:'xintu-v1',state})],{type:'application/octet-stream'}));a.href=url;a.download='GEM芯实验室-学习进度.xintu';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function restore(file){
  if(!file)return;const msg=document.getElementById('backup-msg');
  try{
    const data=JSON.parse(await file.text());if(data.kind!=='xintu-v1'||!data.state?.drafts||!data.state?.done)throw Error();
    state={...empty(),...data.state};introduceNewLessons();hardware=Logic.hardware(state.parts);session.lastRVTrace=state.trace;session.lastRVTraceInfo=state.traceInfo;persist();msg.textContent='已导入 '+total()+' 关的通关记录。';
  }catch{msg.textContent='无法读取这份进度，请选择从本游戏导出的 .xintu 文件。';}
}
function route(){
  const [path,query]=location.hash.slice(1).split('?');
  const [page,id]=path.split('/');
  const from=new URLSearchParams(query).get('from');
  reviewOrigin=lessons.find(l=>l.id===from)||null;
  if(page==='resume'){location.replace(jump(resume().id));return;}
  const next=page==='lab'?lessons.find(l=>l.id===id):null;
  if(next!==lesson){Wiring.unmount();Bench.forget();feedback=null;hints=0;shownSolution=false;}
  lesson=next;
  for(const p of ['map','lab','sandbox','guide'])document.getElementById('nav-'+p)?.classList.toggle('active',p===(lesson?'lab':page==='sandbox'?'sandbox':page==='guide'?'guide':'map'));
  if(lesson){state.last=reviewOrigin?.id??lesson.id;persist();lab();}
  else if(page==='sandbox'){Sandbox.render();}
  else if(page==='guide'){
    guide();
    document.querySelector('.handbook section').insertAdjacentHTML('afterend',learningSequence());
  }else map();
  document.title=(lesson?lesson.title:page==='sandbox'?'自由沙盒':page==='guide'?'学习手册':'学习地图')+' · GEM芯实验室';
  window.scrollTo(0,0);
}
const Study = {submit,hint:()=>{hints=hasBoardHint()||['bits','wave'].includes(lesson.type)||(lesson.id==='decoder'&&Decoder.guided(lesson,currentDraft()))?Number(!hints):Math.min(hints+1,lesson.hints.length);showHints();},solution:()=>{shownSolution=!shownSolution;showHints();},backup,restore};
bindActions(app, Study);
window.addEventListener('hashchange',route);route();
