import { RV } from '../engine/rv32.js';
import { Logic } from '../engine/logic.js';
import { pipelineUI } from './pipeline.js';
import { CircuitCourse } from '../lessons/circuit-course.js';
import { LessonHints } from '../lessons/lesson-hints.js';
import { DragParts } from './drag-parts.js';
import { Decoder } from './decoder.js';
import { PairGuide } from './pair-guide.js';
import { Wiring } from './wiring.js';
import { session } from './session.js';

const html = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const get=()=>session.labContext();
const patch=d=>session.setLabDraft(d);
const result=(ok,message)=>({ok,message});
const selected=(v,t)=>v===t?' selected':'';
const btn=(label,action,cls='btn',arg='')=>'<button class="'+cls+'" data-click="'+action+'" data-arg="'+arg+'">'+label+'</button>';
const sources=['第二个操作数','算术逻辑单元','寄存器写回','数据内存写入'];
const choices=[[['rs2','第二个寄存器 rs2'],['imm','指令中的立即数']],[['add','相加'],['sub','相减']],[['none','不写入'],['alu','运算结果'],['mem','内存读数']],[['off','关闭'],['on','开启']]];
function ctl(d){return d.control||['','','',''];}
let currentMachine=null,lastEdit=null,activeCase=0,lastError='';
function forget(){currentMachine=null;lastEdit=null;activeCase=0;lastError='';}
function lampBits(l,d){return d.bits??l.startBits??l.weights.map(()=>0);}
function dots(weight){return '<span class="dotcard" aria-hidden="true">'+Array.from({length:weight},()=>'<i></i>').join('')+'</span>';}
function lampName(count,i){
  if(count===1)return '灯';
  if(count===2)return i===0?'左灯':'右灯';
  return '第 '+(i+1)+' 盏灯';
}
function cards(weights,bits,interactive){
  const counted=weights.length>1;
  return '<div class="bitstrips">'+bits.map((v,i)=>{
    const name=lampName(bits.length,i);
    const control=interactive?'<button type="button" class="toggle" id="switch-'+i+'" data-switch="'+i+'" aria-label="'+name+'的开关" aria-pressed="'+Boolean(v)+'" title="点击切换，也可向右拖开、向左拖关">'+DragParts.switchThumb()+'<b>'+v+'</b></button>':'';
    return '<div class="bitunit '+(v?'hot':'')+'"><span class="bitlabel">'+name+'</span><span class="lamp"></span><span class="lampstate">'+(v?'亮':'灭')+'</span>'+(counted?dots(weights[i])+'<span class="cardvalue">'+weights[i]+' 点卡</span>':'')+control+'</div>';
  }).join('')+'</div>';
}
function bitPanel(l,d){
  const bits=lampBits(l,d),values=bits.map((b,i)=>b*l.weights[i]),n=values.reduce((a,b)=>a+b,0);
  const counted=bits.length>1;
  const target=l.targetCode?'要摆出的记法　'+l.targetCode:counted?'要凑的点数　'+l.target:'要让灯'+(l.target?'亮':'灭');
  const readout=counted?'<div class="dotread"><span>亮卡上的点</span><strong>'+values.join(' + ')+' = '+n+'</strong></div>':'<div class="dotread"><span>现在的灯</span><strong>'+(n?'亮 · 1':'灭 · 0')+'</strong></div>';
  const code=l.showCode?'<div class="dotread"><span>从左到右记作</span><strong>'+bits.join('')+'</strong></div>':'';
  return '<div class="bitboard dotboard"><div class="bench-top"><span>← 拖动关闭　拖动打开 →</span><b>'+target+'</b></div>'+cards(l.weights,bits,true)+'<div class="dotreadouts" aria-live="polite">'+readout+code+'</div></div>';
}
function bit(i,value){
  const {l,d}=get(),bits=[...lampBits(l,d)];bits[i]=value;patch({bits});
  document.getElementById('switch-'+i)?.focus({preventScroll:true});
}
function choicePanel(l,d){
  const options=l.options.map((label,i)=>'<button class="pick" type="button" aria-pressed="'+(d.choice===i)+'" data-click="bench-choose" data-arg="'+i+'"><i></i>'+html(label)+'</button>').join('');
  const reason=d.choice==null?'':'<p class="choice-reason" role="status">'+html(l.explanations[d.choice])+'</p>';
  return '<p class="pickprompt">'+html(l.prompt)+'</p><div class="picklist">'+options+'</div>'+reason;
}
function choose(choice){patch({choice});document.querySelector('#bench .pick[aria-pressed="true"]')?.focus({preventScroll:true});}
function wavePanel(l,d){
  const answers=d.wave||[];
  const i=l.expected.findIndex((q,i)=>q!==answers[i]);
  const tryRow=i<0?'':btn('去实验台试第 '+(i+1)+' 拍','bench-tryRow','btn',i);
  return '<p>初始输出 Q = <b>'+l.initial+'</b>。在每一行选出这个上升沿之后的 Q。</p>'+tryRow+'<table class="data"><thead><tr><th>时钟上升沿</th>'+l.columns.map(c=>'<th>'+html(c)+'</th>').join('')+'<th>我的 Q</th></tr></thead><tbody>'+l.rows.map((row,i)=>'<tr><td>第 '+(i+1)+' 拍 ↑</td>'+row.map(v=>'<td>'+v+'</td>').join('')+'<td><select aria-label="第 '+(i+1)+' 拍的 Q" data-change="bench-wave" data-arg="'+i+'"><option value="">选 Q</option>'+[0,1].map(v=>'<option'+selected(answers[i],v)+'>'+v+'</option>').join('')+'</select></td></tr>').join('')+'</tbody></table>';
}
function tryRow(i){
  const {l}=get(),row=l.rows[i];
  patch({trial:{row:i+1,q:i?l.expected[i-1]:l.initial,input:row[0],en:row[1]??1,count:0}});
  document.querySelector('#bench .trial').scrollIntoView({block:'center'});
}
function wave(i,v){const a=[...(get().d.wave||[])];a[i]=v===''?null:+v;patch({wave:a});document.querySelectorAll('#bench select')[i]?.focus({preventScroll:true});}
const pathSamples={
  addi:{src:'addi x5, x1, 3',init:{regs:{x1:7}},see:m=>'x5 = '+m.regs[5],want:'x5 = 10'},
  lw:{src:'lw x5, 4(x1)',init:{regs:{x1:256},mem:{260:19}},see:m=>'x5 = '+m.regs[5],want:'x5 = 19'},
  sw:{src:'sw x5, 4(x1)',init:{regs:{x1:256,x5:19}},see:m=>'地址 260 的字 = '+m.mem.getInt32(260,true),want:'地址 260 的字 = 19'},
  beq:{src:'beq x1, x2, target\naddi x5, x0, 1\ntarget: addi x5, x0, 2',init:{regs:{x1:7,x2:7}},see:m=>'PC = '+m.pc,want:'PC = 8'}
};
const pathInputs={
  addi:{name:'x1',values:[0,7,12],base:7,init:v=>({regs:{x1:v}})},
  lw:{name:'内存[260]',values:[0,19,35],base:19,init:v=>({regs:{x1:256},mem:{260:v}})},
  beq:{name:'x2',values:[0,7,9],base:7,init:v=>({regs:{x1:7,x2:v}})}
};
function pathResult(l,d,initial=pathSamples[l.instruction].init){
  const p=pathSamples[l.instruction],values=ctl(d);
  if(values.some(v=>!v))return '四根控制线接齐后，这里会显示本拍结果。';
  try{const m=RV.machine(RV.assemble(p.src),initial,get().hardware);RV.step(m,{[l.instruction]:values});return p.see(m);}
  catch(e){return e.message;}
}
function controlHint(l,d){
  const goal=RV.controls[l.instruction],i=goal.findIndex((v,k)=>ctl(d)[k]!==v);
  if(i<0)return {kind:'inspect',title:'四根控制线已接对',action:'试改下方一个输入值，对照「按你的接线运行」和「这组输入的目标」。',reason:'两行显示的都是当前输入对应的结果。按「检查并通关」可以完成本关。'};
  const label=choices[i].find(([key])=>key===goal[i])[1];
  const reasons={
    addi:['这条指令把寄存器里的数和指令末尾的 3 相加。','要执行的是加法。','相加的结果要放进目标寄存器。','这条指令只改寄存器。'],
    lw:['地址由寄存器里的起点加上指令中的偏移量得到。','把起点和偏移量相加，得到读数的地址。','写回目标寄存器的是从这个地址读出的数。','这次只从内存读数。'],
    sw:['写内存时偏移量写在指令里，先和基址相加。','把起点和偏移量相加，得到写入地址。','存储指令不把结果写回寄存器。','这次要把寄存器里的数写入内存。'],
    beq:['这条指令要比较两个寄存器里的数。','两数相减结果是 0，说明它们相等。','比较会改变下一条指令的位置，寄存器里的数保持原值。','比较寄存器不需要写内存。']
  };
  return {kind:'wire',from:'cs:'+i+':'+goal[i],to:'ct:'+i,title:'接第 '+(i+1)+' 行的「'+sources[i]+'」',
    action:'把左边「'+label+'」右侧的圆点拖到同一行「'+sources[i]+'」左侧的圆点。'+(ctl(d)[i]?'松手就会换掉原来的线。':''),
    reason:reasons[l.instruction][i]};
}
function datapath(l,d){
  const p=pathSamples[l.instruction],input=pathInputs[l.instruction],value=d.operand??input?.base;
  const initial=input?input.init(value):p.init;
  const registers=Object.entries(initial.regs).map(([k,v])=>k+' = '+v);
  const memory=Object.entries(initial.mem??{}).map(([k,v])=>'内存['+k+'] = '+v);
  const buttons=input?'<div class="trial-controls"><div class="trial-options"><span>试改 '+input.name+'</span>'+
    input.values.map(v=>'<button type="button" class="btn" data-operand="'+v+'" aria-pressed="'+(v===value)+'" data-click="bench-operand" data-arg="'+v+'">'+v+(v===input.base?'（题设）':'')+'</button>').join('')+'</div></div>':'';
  const expected=pathResult(l,{control:RV.controls[l.instruction]},initial);
  return '<div class="pathdiagram">'+['取指 PC','译码','ALU 运算','访存','写回'].map(x=>'<span>'+x+'</span>').join('<i>→</i>')+'</div><pre>'+html(p.src.split('\n')[0])+'\n'+registers.concat(memory).join('，')+'</pre>'+Wiring.controlBoard(sources,choices,ctl(d),controlHint(l,d))+buttons+'<p class="readout" aria-live="polite">按你的接线运行　<b>'+html(pathResult(l,d,initial))+'</b><br>这组输入的目标　'+html(expected)+'</p>';
}
function operand(value){session.setLabDraft({operand:value},{keepResult:true});document.querySelector('#bench [data-operand="'+value+'"]')?.focus({preventScroll:true});}
function asmText(l,d){return d.code??l.starter;}
function boot(l,d,which){
  const source=asmText(l,d),p=RV.assemble(source);
  if(!p.length)throw Error('先写一条汇编指令，再运行。');
  const m=RV.machine(p,l.cases[which]||{},get().hardware);
  return m;
}
function asmPanel(l,d){
  const m=currentMachine,source=asmText(l,d),c=l.cases[activeCase]||{},trace=m?.trace||[],last=trace.at(-1);
  const fmt=obj=>Object.entries(obj||{}).map(([k,v])=>html(k)+' = '+v).join('，');
  const memoryAddrs=[...new Set([...Object.keys(c.mem||{}),...Object.keys(c.expectMem||{})])];
  if(l.id==='rv-save-return-address')memoryAddrs.push(c.regs.x2-16+12);
  const memory=memoryAddrs.map(k=>{
    const word=m?m.mem.getInt32(+k,true):(c.mem?.[k]??0);
    if(l.id==='rv-little-endian'){
      const bytes=Array.from({length:4},(_,i)=>'['+(Number(k)+i)+'] '+((word>>>(8*i))&255).toString(16).padStart(2,'0').toUpperCase());
      return '按地址从小到大　'+bytes.join('　')+'<br>合起来读作　'+RV.hex(word);
    }
    return (l.id==='rv-save-return-address'?'保存旧 ra 的位置　':'')+'内存['+k+'] = '+word;
  }).join('　');
  const touched=new Set([0,...Object.keys(c.regs||{}).map(RV.reg),...Object.keys(c.expectRegs||{}).map(RV.reg),...trace.map(t=>t.rd).filter(v=>v!==null)]);
  let list='';
  if(m)list='<div class="inslist">'+m.program.map(e=>'<div class="'+(e.pc===m.pc?'here':'')+'"><span>'+RV.hex(e.pc)+'</span> <span>'+RV.hex(e.word)+'</span> <b>'+html(e.text)+'</b></div>').join('')+'</div>';
return '<label class="editorlabel" for="code">汇编编辑器 <span>RV32I · Ctrl+Enter 运行 · Shift+Enter 单步</span></label><textarea id="code" spellcheck="false" autocapitalize="off" data-keydown="bench-editorKey" data-input="bench-edit">'+html(source)+'</textarea><div class="tools"><select aria-label="实验输入" data-change="bench-changeCase">'+l.cases.map((v,i)=>'<option value="'+i+'"'+selected(i,activeCase)+'>'+html(v.label||'输入 '+(i+1))+'</option>').join('')+'</select>'+btn('单步执行','bench-step')+btn('运行到结束','bench-run','btn primary')+btn('回到程序开头','bench-restart')+(source!==l.starter?btn('恢复起步代码','bench-resetCode'):'')+'</div><p class="small">初始寄存器　'+(fmt(c.regs)||'全部为 0')+(c.mem?'　初始内存　'+fmt(c.mem):'')+'。数据内存共 64 KiB，小端存放，程序从地址 0 开始。</p>'+(lastError?'<p class="feedback error" role="alert">'+html(lastError)+'</p>':'')+'<div class="regboard"><div class="bench-top"><span>处理器状态</span><span>'+(m?(m.done?'已停机':'下一条 PC '+RV.hex(m.pc)):'等待执行')+'</span></div><div class="regs">'+[...touched].sort((a,b)=>a-b).map(i=>'<span>x'+i+' <small>'+RV.aliases[i]+'</small><b>'+(m?m.regs[i]:(c.regs?.['x'+i]??c.regs?.[RV.aliases[i]]??0))+'</b></span>').join('')+'</div>'+(memory?'<div class="memory">'+memory+'</div>':'')+'<div class="board-foot">'+(last?'最近执行　'+html(last.text)+'　·　'+html(last.note):'每次单步执行一条指令，观察 PC 和寄存器如何变化。')+'</div></div>'+list+(m?'<details><summary>查看全部 32 个寄存器</summary><pre>'+Array.from(m.regs,(v,i)=>'x'+i+' ('+RV.aliases[i]+') = '+v+'　'+RV.hex(v)).join('\n')+'</pre></details>':'');
}
function edit(value){
  currentMachine=null;lastEdit=null;lastError='';session.saveDraftOnly({code:value});
  const {l,d}=get(),editor=document.getElementById('code');
  // 保留正在输入的光标，更新编辑器以下的运行状态。
  const panel=document.createElement('div');panel.innerHTML=asmPanel(l,d);
  const parent=editor.parentElement;
  while(editor.nextSibling)editor.nextSibling.remove();
  const fresh=panel.querySelector('textarea');
  while(fresh.nextSibling)parent.append(fresh.nextSibling);
}
function changeCase(v){activeCase=+v;currentMachine=null;lastError='';session.refreshBench();}
function restart(){currentMachine=null;lastError='';session.refreshBench();}
function resetCode(){currentMachine=null;lastEdit=null;lastError='';session.setLabDraft({code:get().l.starter});}
function editorKey(e){
  const el=e.target;
  if(e.key==='Tab'){
    e.preventDefault();
    const s=el.selectionStart,end=el.selectionEnd;
    el.setRangeText('  ',s,end,'end');
    edit(el.value);
  }else if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();execute(true);}
  else if(e.shiftKey&&e.key==='Enter'){e.preventDefault();execute(false);}
}
function execute(all){
  const {l,d,overrides}=get(),code=asmText(l,d);
  try{
    if(!currentMachine||lastEdit!==code||currentMachine.done){currentMachine=boot(l,d,activeCase);lastEdit=code;}
    lastError='';
    if(all)RV.run(currentMachine,overrides);else RV.step(currentMachine,overrides);
    if(currentMachine.done)session.rememberTrace(currentMachine.trace);
  }catch(e){lastError=e.message;}
  session.refreshBench();
}
function check(l,d){
  if(Decoder.guided(l,d))return Decoder.check(l,d);
  if(l.type==='bits'){
    const bits=lampBits(l,d),v=l.weights.reduce((n,w,i)=>n+w*bits[i],0);
    if(v===l.target)return result(true,bits.length===1?'灯'+(v?'亮了，记作 1。':'灭了，记作 0。'):'现在亮卡上合计 '+v+' 个点。'+(l.showCode?'从左到右记作 '+bits.join('')+'。':''));
    return result(false,(bits.length>1?'现在亮卡合计 '+v+' 点，目标是 '+l.target+' 点。':'')+LessonHints.next(l,d));
  }
  if(l.type==='choice')return d.choice==null?result(false,'先选一个答案，再检查。'):result(d.choice===l.correct,l.explanations[d.choice]);
  if(l.type==='number'){
    const filled=String(d.number??'').trim(),ok=filled!==''&&Number(filled)===l.answer;
    return result(ok,ok?'结果正确。':(filled?'当前填写的是 '+filled+'。':'先用实验台试一次，再填数。')+LessonHints.next(l,d));
  }
  if(l.type==='wave'){
    const i=l.expected.findIndex((v,i)=>d.wave?.[i]!==v);
    return result(i<0,i<0?'每一拍的输出都正确。':LessonHints.next(l,d)+' 也可以点「去实验台试第 '+(i+1)+' 拍」。');
  }
  if(l.type==='circuit'){
    const vals=Logic.truth(l,d),i=vals.findIndex((s,i)=>s!==String(l.expected[i]));
    if(i!==-1&&(PairGuide.matches(l)||CircuitCourse.matches(l))){
      const guide=PairGuide.matches(l)?PairGuide.next(l,d):CircuitCourse.next(l,d);
      return result(false,guide.action+' 实验台可以标出操作位置。');
    }
    return result(i===-1,i===-1?'全部 '+vals.length+' 组输入均产生正确输出。':'当 '+l.inputs.map((v,j)=>v+'='+Logic.combinations(l)[i][j]).join('、')+'，输出应为 '+l.expected[i]+'，你的电路输出 '+vals[i]+'。中点 · 表示还没有接通信号。');
  }
  if(l.type==='datapath'){
    const k=RV.controls[l.instruction].findIndex((v,i)=>v!==ctl(d)[i]);
    return result(k<0,k<0?'这组控制信号已接入后续程序。实测 '+pathResult(l,d)+'。':controlHint(l,d).action);
  }
  if(l.type==='asm'){
    let selectedRun;
    try{
      for(const [i,c] of l.cases.entries()){
        const m=boot(l,d,i);RV.run(m,get().overrides);if(i===activeCase)selectedRun=m;
        for(const [name,v] of Object.entries(c.expectRegs||{}))if(m.regs[RV.reg(name)]!==(v|0))return result(false,(c.label||'输入 '+(i+1))+'：'+name+' 应为 '+v+'，实际为 '+m.regs[RV.reg(name)]+'。选择该组输入并单步检查。');
        for(const [addr,v] of Object.entries(c.expectMem||{}))if(m.mem.getInt32(+addr,true)!==(v|0))return result(false,(c.label||'输入 '+(i+1))+'：地址 '+addr+' 应存放 '+v+'，实际为 '+m.mem.getInt32(+addr,true)+'。');
      }
      session.rememberTrace(selectedRun.trace);
      return result(true,'程序在 '+l.cases.length+' 组输入下均得到目标结果。执行过的指令可在流水线实验中查看。');
    } catch(e){return result(false,e.message);}
  }
  return pipelineUI.check(l,d);
}
function render(l,d){
  switch(l.type){
    case 'bits':return bitPanel(l,d);
    case 'choice':return choicePanel(l,d);
    case 'number':return '<pre class="problem">'+html(l.example)+'</pre><label class="answer">'+html(l.question)+'<input type="number" step="1" value="'+html(d.number??'')+'" data-input="number" placeholder="输入整数"></label>';
    case 'wave':return wavePanel(l,d);
    case 'circuit':return Decoder.matches(l)?Decoder.render(l,d):Wiring.circuit(l,d);
    case 'datapath':return datapath(l,d);
    case 'asm':return asmPanel(l,d);
    default:return pipelineUI.render(l,d);
  }
}
export const Bench = {render,check,forget,html,bit,choose,wave,tryRow,operand,controlHint,edit,changeCase,restart,resetCode,editorKey,execute};
