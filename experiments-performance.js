(() => {
  const {register,options,readings,panel,steps}=Experiments;
  const esc=v=>Bench.html(v);
  const stageName={IF:'取指',ID:'译码',EX:'执行',MEM:'访存',WB:'写回'};
  const inst=(op,text,rd,rs1,rs2=null)=>({op,text,rd,rs1,rs2});
  register('step-one-instruction step-two-overlap step-read-cell step-find-writer step-forward-result',(s,l)=>{
    const single=l.id==='step-one-instruction', data=['step-find-writer','step-forward-result'].includes(l.id);
    const forward=s.forward??Number(l.id==='step-forward-result'), dep=s.dep??1;
    const seq=single?[inst('lw','lw x4, 8(x1)',4,1)] : data?
      [inst('add','add x5, x1, x2',5,1,2),inst('sub','sub x8, x4, x'+(dep?5:3),8,4,dep?5:3)]:
      [inst('addi','addi x1, x0, 3',1,0),inst('addi','addi x2, x0, 5',2,0)];
    const result=pipelineModel.schedule(seq,{forwarding:!!forward});
    const n=Math.min(s.step??0,result.cycles);
    const controls=(data?options('后一条读取','dep',dep,[[1,'x5（前一条的结果）'],[0,'x3（独立）']])+
      options('转发','forward',forward,[[0,'关'],[1,'开']]):'')+steps('step',n,result.cycles,'走一拍');
    const positions=result.rows.map(row=>{
      const mark=row.marks[n-1], finished=row.marks.indexOf('WB')>=0 && row.marks.indexOf('WB')+1<n;
      return [row.text,mark?stageName[mark.replace('停','')]+' · '+mark:finished?'已完成':'尚未进入'];
    });
    if(single)positions.push(['本拍发生了什么',['等待取指','取到 lw','读出 x1 = 100','算出地址 100 + 8 = 108','从地址 108 读到 42','把 42 写入 x4'][n]]);
    else if(data)positions.push(['两条指令的关系',dep?'sub 需要 add 产生的 x5':'sub 不读 x5，可以独立执行']);
    let grid='';
    if(['step-two-overlap','step-read-cell'].includes(l.id)){
      const cells=result.rows.map(row=>'<tr><th scope="row">'+esc(row.text)+'</th>'+[1,2,3,4].map(t=>{
        const mark=row.marks[t-1];
        return '<td class="'+(n===t?'this-tick':'')+'">'+(t>n?'…':mark||'·')+'</td>';
      }).join('')+'</tr>').join('');
      grid='<table class="first-timeline"><caption>前四拍 · 每行跟一条指令</caption><thead><tr><th>指令</th>'+[1,2,3,4].map(t=>'<th>第 '+t+' 拍</th>').join('')+'</tr></thead><tbody>'+cells+'</tbody></table>';
    }
    return panel('逐拍观察指令的位置',controls,grid+readings(positions));
  });
  register('perf-period',s=>{
    const design=s.design??0,original=pipelineModel.timingDesigns[design];
    const delay=s.delay??original.delays[2],delays=[...original.delays];
    delays[2]=delay;
    const r=pipelineModel.timing({...original,delays});
    return panel('试改执行级的延迟，看整段用时',options('电路设计','design',design,[[0,'关闭转发'],[1,'开启转发']])+
      options('执行级延迟（ns）','delay',delay,[0.8,1,1.5,2]),
      readings([['周期数',r.cycles],['时钟周期',Number(r.period.toFixed(2))+' ns'],['整段用时',Number(r.time.toFixed(2))+' ns']]));
  });
  register('step-cpi',s=>{
    const cycles=s.cycles??6,done=s.done??4;
    return panel('改变拍数或完成条数',options('经过的拍数','cycles',cycles,[4,6,8])+options('完成指令数','done',done,[2,3,4]),
      readings([['每条指令平均用时',cycles+' ÷ '+done+' ≈ '+Number((cycles/done).toFixed(2))+' 拍']]));
  });
  register('step-cache-hit',s=>{
    const addr=s.addr??12,n=s.step??0;
    const visits=[12,addr].slice(0,n),result=pipelineModel.cacheAccesses(visits,{blockSize:8,sets:1});
    const last=result.steps.at(-1);
    return panel('连续读两次内存，看第二次能否命中',options('第二次读的地址','addr',addr,[7,12,15,16])+steps('step',n,2,'读取下一地址'),
      readings([['最近读取',last?'地址 '+last.address:'尚未读取'],['缓存里保存的地址',last?last.block*8+' 至 '+(last.block*8+7):'空'],
        ['本次结果',last?(last.hit?'命中':'缺失，装入整块'):'等待第一次读取']]));
  });
  register('step-clock-time',s=>{
    const period=s.period??3,cycles=s.cycles??4, t=cycles*period;
    return panel('改变甲的设计，与乙比较',options('甲的总拍数','cycles',cycles,[3,4,5])+options('甲每拍的纳秒数','period',period,[1,2,3]),
      readings([['甲用时',cycles+' × '+period+' = '+t+' 纳秒'],['乙用时','5 × 2 = 10 纳秒'],['先完成',t===10?'同时完成':t<10?'甲':'乙']]));
  });
  function ibexGrid(label,stages,n,tick){
    const cols=n+stages.length-1;
    const rows=Array.from({length:n},(_,i)=>{
      const cells=Array.from({length:cols},(__,c)=>{
        const t=c+1,s=t-(i+1);
        const mark=t>tick?'':s>=0&&s<stages.length?stages[s]:'';
        const cls=mark==='ID/EX'?'EX':mark;
        return '<td'+(t===tick?' class="this-tick"':'')+'>'+(mark?'<span class="sim-stage '+cls+'">'+mark+'</span>':t<=tick&&s>=stages.length?'✓':'·')+'</td>';
      }).join('');
      return '<tr><th scope="row">I'+(i+1)+'</th>'+cells+'</tr>';
    }).join('');
    return '<div class="core-box"><div class="core-head"><strong>'+label+'</strong><span>已完成 '+Math.max(0,Math.min(n,tick-stages.length+1))+' / '+n+'</span></div>'+
      '<div class="sim-scroll" tabindex="0"><table class="sim-timeline"><thead><tr><th>指令</th>'+Array.from({length:cols},(_,c)=>'<th'+(c+1===tick?' class="this-tick"':'')+'>'+(c+1)+'</th>').join('')+
      '</tr></thead><tbody>'+rows+'</tbody></table></div></div>';
  }
  register('cores-ibex-fill',s=>{
    const n=s.n??8, tick=Math.min(s.step??0,n+4);
    const done=depth=>Math.max(0,Math.min(n,tick-depth+1));
    const visual='<div class="core-compare">'+ibexGrid('Ibex 两级 (IF → ID/EX)',['IF','ID/EX'],n,tick)+
      ibexGrid('五级流水线 (IF → ID → EX → MEM → WB)',['IF','ID','EX','MEM','WB'],n,tick)+'</div>';
    return panel('让两条流水线从空载一起起步',options('独立指令数','n',n,[2,4,8])+steps('step',tick,n+4,'走一拍'),
      visual+readings([['两级已完成',done(2)+' / '+n],['五级已完成',done(5)+' / '+n],['当前周期',tick]]));
  });
  register('cores-ibex-target-alu',s=>{
    const jumps=s.jumps??4,shared=24+2*jumps,dedicated=24+jumps,max=36;
    const bar=(name,val,extra)=>'<div class="core-bar-row"><span>'+name+'</span><div class="core-bar"><i style="width:'+(24/max*100)+'%">24</i>'+(extra?'<b style="width:'+(extra/max*100)+'%">+'+extra+'</b>':'')+'</div><strong>'+val+' 拍</strong></div>';
    const visual='<div class="core-bars">'+bar('共用主 ALU',shared,2*jumps)+bar('独立目标加法器',dedicated,jumps)+'</div>';
    return panel('改变实际跳转次数，比较等待',options('6 条分支中实际跳转','jumps',jumps,[0,2,4,6]),
      visual+readings([['共用加法器',24+' + '+jumps+' × 2 = '+shared+' 拍'],
        ['独立目标加法器',24+' + '+jumps+' × 1 = '+dedicated+' 拍'],['节省',jumps+' 拍']]));
  });
  // 发射时先读取本拍已就绪的集合，同拍新发射的指令要到后续周期才能供数。
  function issuePlan(deps,latency,width) {
    const issued=deps.map(()=>0), plan=[];
    for(let tick=1;issued.some(v=>v===0);tick++){
      const ready=deps.map((dep,i)=>!issued[i]&&(dep===null||issued[dep]>0&&issued[dep]+latency[dep]<=tick));
      const picked=ready.flatMap((ok,i)=>ok?[i]:[]).slice(0,width);
      picked.forEach(i=>issued[i]=tick);
      plan.push(picked);
    }
    return plan;
  }
  register('step-ready-pair step-ready-bypass cores-issue-width cores-ready-first',(s,l)=>{
    const pair=l.id==='step-ready-pair', serial=['step-ready-bypass','cores-ready-first'].includes(l.id);
    const width=s.width??(serial?1:2), depends=s.dep??1;
    const shortQueue=l.id==='step-ready-bypass';
    const deps=pair?[null,depends?0:null]:shortQueue?[null,0,null]:[null,0,null,serial?2:1], latency=deps.map((_,i)=>serial&&i===0?3:1);
    const plan=issuePlan(deps,latency,width), n=Math.min(s.step??0,plan.length);
    const picked=plan[n-1]??[];
    const issuedAt=deps.map((_,i)=>plan.findIndex(t=>t.includes(i))+1);
    const rules=pair?(depends?'I2 读取 I1 产生的 x5':'I1 和 I2 的输入都已就绪'):
      shortQueue?'I2 等 I1，I3 独立。I1 的结果在第 4 拍可用。':'I2 等 I1，I3 独立，I4 等 '+(serial?'I3。I1 的结果在第 4 拍可用。':'I2。结果从下一拍可用。');
    const queueCards='<div class="core-queue">'+deps.map((dep,i)=>{
      const t=issuedAt[i], isNow=picked.includes(i), gone=t>0&&t<n;
      const ready=dep===null||(issuedAt[dep]>0&&issuedAt[dep]<n&&issuedAt[dep]+latency[dep]<=n);
      const badge=isNow?'本拍发射':gone?'第 '+t+' 拍已发':n===0?'尚未开始':ready?'就绪排队':'等 I'+(dep+1);
      const stateCls=isNow?'active':gone?'done':ready&&n>0?'ready':'wait';
      return '<div class="queue-slot '+stateCls+'"><b>I'+(i+1)+'</b><small>'+(dep===null?'独立':'等 I'+(dep+1))+'</small><span>'+badge+'</span></div>';
    }).join('')+'</div>';
    const timeline='<div class="core-ticks">'+plan.map((list,idx)=>{
      const t=idx+1;
      return '<div class="tick-chip'+(t===n?' current':'')+(t>n?' future':'')+'"><span>第 '+t+' 拍</span><b>'+(t<=n?(list.map(i=>'I'+(i+1)).join('、')||'等待'):'…')+'</b></div>';
    }).join('')+'</div>';
    return panel('逐拍从队列发射',options('每拍最多发射','width',width,[[1,'1 条'],[2,'2 条']])+
      (pair?options('I2 的输入','dep',depends,[[1,'等待 I1'],[0,'独立']]):'')+steps('step',n,plan.length,'走一拍'),
      queueCards+timeline+readings([['依赖关系',rules],['本拍发射',n?(picked.map(i=>'I'+(i+1)).join('、')||'等待数据'):'尚未开始'],
        ['仍在排队',deps.map((_,i)=>i).filter(i=>!plan.slice(0,n).some(t=>t.includes(i))).map(i=>'I'+(i+1)).join('、')||'全部发出']]));
  });
  register('step-commit-in-order cores-retire-order',(s,l)=>{
    const pair=l.id==='step-commit-in-order', finish=pair?[4,1]:[4,1,2,3], width=s.width??(pair?1:2);
    let head=0;const plan=[];
    for(let tick=1;head<finish.length;tick++){
      const picked=[];
      while(head<finish.length&&picked.length<width&&finish[head]<tick)picked.push(head++);
      plan.push(picked);
    }
    const n=Math.min(s.step??0,plan.length), retired=plan.slice(0,n).flat(), picked=plan[n-1]??[];
    const deq=finish.findIndex((_,i)=>!retired.includes(i));
    const rob='<div class="core-queue rob-strip">'+finish.map((f,i)=>{
      const isNow=picked.includes(i), isDone=retired.includes(i)&&!isNow, ready=f<=n;
      const cls=isNow?'active':isDone?'done':ready?'ready':'wait';
      const label=isNow?'本拍提交':isDone?'已提交':ready?'已完成等提交':'第 '+f+' 拍末完成';
      return '<div class="queue-slot '+cls+'"><b>I'+(i+1)+(i===deq?' <em>队头</em>':'')+'</b><small>第 '+f+' 拍末完</small><span>'+label+'</span></div>';
    }).join('')+'</div>';
    return panel('观察拍末的完成与提交',options('每拍最多提交','width',width,[[1,'1 条'],[2,'2 条']])+steps('step',n,plan.length,'走一拍'),
      rob+readings([['各条指令完成的拍末',finish.map((t,i)=>'I'+(i+1)+' 第'+t+'拍').join('，')],
        ['已完成，等提交',finish.flatMap((t,i)=>t<=n&&!retired.includes(i)?['I'+(i+1)]:[]).join('、')||'无'],
        ['本拍提交',picked.map(i=>'I'+(i+1)).join('、')||'无']]));
  });
})();
