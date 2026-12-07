(() => {
  const names={AND:'与门',OR:'或门',XOR:'异或门',NOT:'非门',NAND:'与非门',NOR:'或非门',XNOR:'同或门'};
  const h=value=>Bench.html(value);
  const sourceKey=id=>'s:'+id;
  const gateKey=(id,pin)=>'g:'+id+':'+pin;
  const outKey=i=>'y:'+i;
  let mounted=null;
  function jack(key,label,side,{from='',value=null}={}){
    return '<button type="button" class="wire-jack '+side+'" data-jack="'+h(key)+'" data-side="'+side+
      '" data-from="'+h(from)+'" data-value="'+(value??'')+'" aria-label="'+h(label)+'" title="'+h(label)+(from?' · 拖到空白处拔线':'')+'"><i></i></button>';
  }
  function stage(content,style=''){
    return '<div class="wire-scroll"><div class="wire-stage" style="'+style+'"><canvas class="wire-ink" aria-hidden="true"></canvas>'+content+'</div></div>';
  }
  function toolsBar(gates,hasNodes,arrange=false){
    if(!gates.length)return '';
    return '<div class="wire-tools"><span>添加元件</span>'+gates.map(g=>'<button type="button" class="part-tool" data-add="'+g+'" title="点击自动放入，或按住拖到画布指定位置"><i aria-hidden="true">⠿</i> '+names[g]+' <small>'+g+'</small></button>').join('')+
      (arrange&&hasNodes?'<button type="button" class="btn pair-arrange" data-arrange>整理电路</button>':'')+
      (hasNodes?'<span class="part-bin">拖到这里移除</span>':'')+'</div>';
  }
  function circuit(l,d,{guideStep=null}={}){
    const nodes=d.nodes||[],outputs=d.outputs||[],inputs=d.input||l.inputs.map(()=>0);
    const sim=Logic.simulate(l,d,inputs);
    const pair=!!guideStep||PairGuide.matches(l),coached=CircuitCourse.matches(l);
    const column=s=>'<div class="wire-column">'+s+'</div>';
    const inCol=l.inputs.map((id,i)=>{
      const v=inputs[i];
      return '<div class="wire-unit input-unit"><button type="button" class="wire-switch" data-switch="'+i+'" aria-label="拨动开关 '+h(id)+'" aria-pressed="'+Boolean(v)+'" title="点击切换，也可向右拖开、向左拖关">'+DragParts.switchThumb()+'<strong>'+h(id)+'</strong><small>开关 · '+v+'</small></button>'+
        jack(sourceKey(id),id+' 出线端','source',{value:v})+'</div>';
    });
    const outCol=l.outputs.map((id,i)=>{
      const v=sim.result[i],from=outputs[i];
      return '<div class="wire-unit output-unit '+(v===1?'glowing':'')+'">'+jack(outKey(i),id+' 进线端','sink',{from:from?sourceKey(from):''})+
        '<span class="wire-lamp"></span><strong>'+h(id)+'</strong><small>'+(!from?'待接线':v==null?(guideStep?'等接线':'上游未接齐'):v?'灯亮 · 1':'灯灭 · 0')+'</small></div>';
    });
    const gateCards=nodes.map((n,i)=>{
      const pins=n.pins.map((from,k)=>'<div class="gate-inlet">'+jack(gateKey(n.id,k),n.id+' 输入 '+(k+1),'sink',{from:from?sourceKey(from):''})+'<span>'+(k+1)+'</span></div>').join('');
      const p=DragParts.position(n,i,nodes.length);
      const label=pair||coached?'<small>'+h(n.id)+' · '+h(n.gate)+'</small><strong>'+names[n.gate]+'</strong><span class="pair-value" data-high="'+(sim.signals[n.id]===1)+'">'+(sim.signals[n.id]==null?'待接齐':'输出 '+sim.signals[n.id])+'</span>':
        '<small>'+h(n.id)+' · '+names[n.gate]+'</small><strong>'+h(n.gate)+'</strong>';
      return '<div class="wire-unit gate-unit" data-node="'+h(n.id)+'" tabindex="0" aria-label="'+h(n.id)+' '+names[n.gate]+'" title="拖动门身来移动元件" style="left:'+p.x*100+'%;top:'+p.y*100+'%"><div class="gate-inlets">'+pins+'</div>'+label+
        jack(sourceKey(n.id),n.id+' 出线端','source',{value:sim.signals[n.id]})+'</div>';
    });
    const columns=column(inCol.join(''))+column(outCol.join(''));
    const needsSpace=l.inputs.length>2||l.outputs.length>2;
    const wide=needsSpace||(coached&&nodes.length>2);
    const boardMin=pair?294:wide?(nodes.length>=4?720:540):coached?294:l.gates.length?332:248;
    const field=l.gates.length?'<div class="gate-field">'+(nodes.length?gateCards.join(''):'<span class="drop-guide">拖入逻辑门</span>')+'</div>':'';
    const table=Logic.truth(l,d);
    const rows=Logic.combinations(l).map((v,i)=>'<tr><td>'+v.join('　')+'</td><td>'+String(l.expected[i]).split('').join('　')+'</td><td>'+table[i].split('').join('　')+'</td></tr>').join('');
    const step=guideStep||(coached?CircuitCourse.next(l,d):pair?PairGuide.next(l,d):null);
    const guide=step?PairGuide.panel(step):'';
    const mode=CircuitCourse.hasPractice(l)?'<div class="practice-mode"><span>'+(d.boardMode==='practice'?'分步练习':'自由接线')+'</span><button type="button" class="decoder-mode" data-board-mode="'+(d.boardMode==='practice'?'free':'practice')+'">'+(d.boardMode==='practice'?'从空白画布自由搭建':'回到分步练习')+'</button></div>':'';
    const toolbar=guideStep?'':toolsBar(l.gates,!!nodes.length,pair||coached);
    const view='<div class="wire-navigation" hidden><span>横向查看</span><button type="button" data-pan="0">开关</button><button type="button" data-pan=".5">中间元件</button><button type="button" data-pan="1">输出灯</button><span class="output-monitor">'+l.outputs.map((id,i)=>h(id)+' '+(sim.result[i]==null?'待接齐':sim.result[i]?'亮':'灭')).join(' · ')+'</span></div>';
    const height=wide?Math.max(310,88*Math.max(l.inputs.length,l.outputs.length),nodes.length>=5?410:nodes.length>=4?380:0):l.gates.length?250:174;
    return '<div class="wiring'+(pair||coached&&!wide?' pair-board':'')+(coached&&wide?' layered-board':'')+'">'+mode+guide+toolbar+view+stage('<div class="wire-columns">'+columns+'</div>'+field,'--board-min:'+boardMin+'px;--board-height:'+height+'px')+
      '<p class="wire-message" role="status"></p></div><details><summary>查看全部输入组合和当前输出</summary><table class="data"><thead><tr><th>'+l.inputs.join('　')+'</th><th>目标 '+l.outputs.join(' / ')+'</th><th>当前输出</th></tr></thead><tbody>'+rows+'</tbody></table></details>';
  }
  function controlBoard(groups,options,values,step){
    const rows=groups.map((group,i)=>{
      const connected=values[i];
      const signals=options[i].map(([id,text])=>'<div class="control-source"><span>'+h(text)+'</span>'+
        jack('cs:'+i+':'+id,text+' 出线端','source',{value:connected===id?1:0})+'</div>').join('');
      return '<div class="wire-control-row"><div class="control-options">'+signals+'</div><div class="control-in">'+
        jack('ct:'+i,group+' 进线端','sink',{from:connected?'cs:'+i+':'+connected:''})+'<b>'+h(group)+'</b></div></div>';
    }).join('');
    return '<div class="wiring">'+PairGuide.panel(step)+stage('<div class="control-rack">'+rows+'</div>','--board-min:258px')+
      '<p class="wire-message" role="status"></p></div>';
  }
  function changes(l,d,source,dest){
    if(l.type==='datapath'){
      const index=Number(dest.split(':')[1]),parts=source?.split(':');
      if(parts&&Number(parts[1])!==index)throw Error('请把控制线接到同一行对应的进线端。');
      const control=[...(d.control||['','','',''])];
      control[index]=parts?parts[2]:'';
      return {control};
    }
    const id=source?source.slice(2):'';
    if(dest.startsWith('y:')){
      const outputs=[...(d.outputs||[])];outputs[Number(dest.slice(2))]=id;
      return {outputs};
    }
    const [,to,pin]=dest.split(':'),nodes=d.nodes||[];
    const byId=new Map(nodes.map(n=>[n.id,n])),seen=new Set();
    function reaches(signal){
      if(signal===to)return true;
      if(seen.has(signal))return false;
      seen.add(signal);
      return byId.get(signal)?.pins.some(reaches)||false;
    }
    if(id&&reaches(id))throw Error('这条线会绕回同一个门。这一关需要信号从开关一路传向灯。');
    return {nodes:nodes.map(n=>n.id===to?{...n,pins:n.pins.map((old,i)=>i===Number(pin)?id:old)}:n)};
  }
  function unmount(){
    if(mounted){mounted.disconnect();mounted=null;}
  }
  function mount(l,d,{guideStep=null,save=window.setLabDraft}={}){
    unmount();
    const root=document.querySelector('#bench .wiring');
    if(!root)return;
    const board=root.querySelector('.wire-stage'),scroll=root.querySelector('.wire-scroll');
    const theme=getComputedStyle(root);
    const highColor=theme.getPropertyValue('--signal').trim();
    const lowColor=theme.getPropertyValue('--signal-low').trim();
    const guideColor=theme.getPropertyValue('--guide-wire').trim();
    const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d'),message=root.querySelector('.wire-message');
    const jacks=[...root.querySelectorAll('.wire-jack')],byKey=new Map(jacks.map(j=>[j.dataset.jack,j]));
    const sinks=jacks.filter(j=>j.dataset.from);
    const step=guideStep||(PairGuide.matches(l)?PairGuide.next(l,d):CircuitCourse.matches(l)?CircuitCourse.next(l,d):l.type==='datapath'?Bench.controlHint(l,d):null);
    const nav=root.querySelector('.wire-navigation');
    nav?.addEventListener('click',e=>{const button=e.target.closest('[data-pan]');if(button)scroll.scrollLeft=Number(button.dataset.pan)*(scroll.scrollWidth-scroll.clientWidth);});
    root.querySelector('[data-board-mode]')?.addEventListener('click',e=>save({boardMode:e.currentTarget.dataset.boardMode}));
    let guideVisible=false;
    const resting=l.type==='datapath'?'把左边圆点拖到或点击右边同一行的圆点。':l.id==='wire-one-lamp'?'按住 A 右侧圆点拖到 Y 左侧圆点，或依次点击两个圆点。':(d.nodes||[]).length?'拖门身可挪位置，拖或依次点击两端圆点可接线。':'点击或拖上方元件到画布上。';
    let anchor=null,gesture=null,tip=null,hover=null,focusAfter=false,panFrame=0;
    message.textContent=resting+(sinks.length?' 从已接入口拖到空白处或按 Delete 键可拔线。':'');
    function notify(s){message.textContent=s;}
    function commit(patch,focusKey,note){
      const left=scroll.scrollLeft,top=scroll.scrollTop;
      save(patch);
      const newRoot=document.querySelector('#bench .wiring'),newScroll=newRoot.querySelector('.wire-scroll');
      newScroll.scrollLeft=left;newScroll.scrollTop=top;
      newRoot.querySelector('.wire-message').textContent=note;
      if(focusKey)[...newRoot.querySelectorAll('.wire-jack')].find(j=>j.dataset.jack===focusKey)?.focus({preventScroll:true});
    }
    function center(j){
      const r=j.getBoundingClientRect(),b=board.getBoundingClientRect();
      return {x:r.left+r.width/2-b.left,y:r.top+r.height/2-b.top};
    }
    function local(x,y){const b=board.getBoundingClientRect();return {x:x-b.left,y:y-b.top};}
    function curveClear(a,b,c1,c2,others){
      for(let j=1;j<32;j++){
        const t=j/32,u=1-t;
        const p={
          x:u*u*u*a.x+3*u*u*t*c1.x+3*u*t*t*c2.x+t*t*t*b.x,
          y:u*u*u*a.y+3*u*u*t*c1.y+3*u*t*t*c2.y+t*t*t*b.y
        };
        if(others.some(r=>p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom))return false;
      }
      return true;
    }
    function bypass(a,b,cards,bend,lane=0){
      const inside=(p,r)=>p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom;
      const others=cards.filter(r=>!inside(a,r)&&!inside(b,r));
      const c1={x:a.x+bend,y:a.y},c2={x:b.x-bend,y:b.y};
      if(curveClear(a,b,c1,c2,others))return null;
      // 优先尝试上下平缓绕行的贝塞尔曲线，失败时再退化为圆角通道。
      const hit=others.filter(r=>r.right>a.x&&r.left<b.x);
      if(hit.length){
        const minTop=Math.min(...hit.map(r=>r.top)),maxBot=Math.max(...hit.map(r=>r.bottom));
        const candidates=[14,24,36].flatMap(pad=>[minTop-pad-(lane%3)*4,maxBot+pad+(lane%3)*4])
          .filter(y=>y>=8&&y<=board.clientHeight-8)
          .sort((u,v)=>(Math.abs(u-a.y)+Math.abs(u-b.y))-(Math.abs(v-a.y)+Math.abs(v-b.y)));
        for(const cy of candidates){
          const d1={x:a.x+bend,y:cy},d2={x:b.x-bend,y:cy};
          if(curveClear(a,b,d1,d2,others))return {curve:[d1,d2]};
        }
      }
      const clear=(p,q)=>others.every(r=>Math.max(p.x,q.x)<=r.left||Math.min(p.x,q.x)>=r.right||
        Math.max(p.y,q.y)<=r.top||Math.min(p.y,q.y)>=r.bottom);
      const offset=(lane%4)*4;
      const ys=[a.y,b.y,...others.flatMap(r=>[r.top-5-offset,r.bottom+5+offset])].filter(y=>y>=5&&y<=board.clientHeight-5);
      const inner=others.flatMap(r=>[r.left-4,r.right+4]).filter(x=>x>a.x+12&&x<b.x-12);
      const xs=[a.x+12+offset,...inner,b.x-12-offset];
      let best=null,shortest=Infinity;
      for(const y of ys)for(const left of xs)for(const right of xs){
        if(left>right)continue;
        const pts=[a,{x:left,y:a.y},{x:left,y},{x:right,y},{x:right,y:b.y},b];
        if(!pts.slice(1).every((p,i)=>clear(pts[i],p)))continue;
        const score=Math.abs(y-a.y)+Math.abs(y-b.y)+(left-a.x+b.x-right)*.015;
        if(score<shortest){best=pts;shortest=score;}
      }
      return best?{pts:best}:null;
    }
    function rounded(points){
      const path=[];
      for(const p of points){
        const prev=path.at(-1),before=path.at(-2);
        if(prev&&p.x===prev.x&&p.y===prev.y)continue;
        if(before&&(p.x===prev.x&&prev.x===before.x||p.y===prev.y&&prev.y===before.y))path.pop();
        path.push(p);
      }
      for(let i=1;i<path.length-1;i++){
        const a=path[i-1],p=path[i],b=path[i+1];
        const r=Math.min(7,Math.hypot(p.x-a.x,p.y-a.y)/2,Math.hypot(b.x-p.x,b.y-p.y)/2);
        ctx.lineTo(p.x-Math.sign(p.x-a.x)*r,p.y-Math.sign(p.y-a.y)*r);
        ctx.quadraticCurveTo(p.x,p.y,p.x+Math.sign(b.x-p.x)*r,p.y+Math.sign(b.y-p.y)*r);
      }
      ctx.lineTo(path.at(-1).x,path.at(-1).y);
    }
    function drawLine(a,b,color,dashed=false,lane=0,cards=[]){
      ctx.beginPath();ctx.moveTo(a.x,a.y);
      if(b.x>=a.x+8){
        const bend=Math.max(18,(b.x-a.x)*.42);
        const via=cards.length?bypass(a,b,cards,bend,lane):null;
        if(via?.curve)ctx.bezierCurveTo(via.curve[0].x,via.curve[0].y,via.curve[1].x,via.curve[1].y,b.x,b.y);
        else if(via?.pts)rounded(via.pts);
        else ctx.bezierCurveTo(a.x+bend,a.y,b.x-bend,b.y,b.x,b.y);
      }else{
        const around=Math.max(10,Math.min(a.y,b.y)-42-lane*4);
        ctx.bezierCurveTo(a.x+38,a.y,a.x+38,around,a.x+20,around);
        ctx.lineTo(b.x-20,around);ctx.bezierCurveTo(b.x-38,around,b.x-38,b.y,b.x,b.y);
      }
      ctx.strokeStyle=color;ctx.lineWidth=dashed?2.5:3.2;ctx.lineCap='round';ctx.lineJoin='round';ctx.setLineDash(dashed?[7,4]:[]);ctx.stroke();ctx.setLineDash([]);
    }
    function draw(){
      const w=board.clientWidth,h=board.clientHeight,r=Math.min(devicePixelRatio||1,2);
      if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);}
      ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h);
      const rect=board.getBoundingClientRect();
      const cards=[...board.querySelectorAll('.gate-unit')].map(el=>{
        const b=el.getBoundingClientRect();
        return {left:b.left-rect.left-4,right:b.right-rect.left+4,top:b.top-rect.top-4,bottom:b.bottom-rect.top+4};
      });
      sinks.forEach((end,i)=>{
        const start=byKey.get(end.dataset.from);
        if(start&&!(gesture?.dragging&&gesture.start===end))drawLine(center(start),center(end),start.dataset.value==='1'?highColor:lowColor,false,i%6,cards);
      });
      if(guideVisible&&step?.kind==='wire'&&!anchor){
        const a=byKey.get(step.from),b=byKey.get(step.to);
        if(a&&b)drawLine(center(a),center(b),guideColor,true,0,cards);
      }
      if(anchor&&tip){
        const point=hover?center(hover):tip,start=center(anchor);
        if(anchor.dataset.side==='source')drawLine(start,point,guideColor,true);
        else drawLine(point,start,guideColor,true);
      }
    }
    function highlight(){
      for(const j of jacks){
        j.classList.toggle('armed',j===anchor);
        j.classList.toggle('target',!!anchor&&j.dataset.side!==anchor.dataset.side);
        j.classList.toggle('near',j===hover);
      }
      draw();
    }
    function clear(){anchor=null;tip=null;hover=null;highlight();}
    function arm(j,hintNote){
      anchor=j;tip=null;hover=null;highlight();
      notify(hintNote||'已选中 '+j.getAttribute('aria-label')+'，点击另一端圆点即可接线（再点一次取消）。');
    }
    function connect(a,b){
      if(a.dataset.side===b.dataset.side){clear();notify('一根线要连接一个出线端和一个进线端。');return;}
      const [start,end]=a.dataset.side==='source'?[a,b]:[b,a];
      try{
        const update=changes(l,d,start.dataset.jack,end.dataset.jack);
        const note=l.id==='wire-one-lamp'?'A 和 Y 已接通。点一下开关 A，看看灯怎样变化。':'已连接 '+start.getAttribute('aria-label')+' → '+end.getAttribute('aria-label')+'。';
        commit(update,focusAfter?end.dataset.jack:null,note);
      }catch(e){clear();notify(e.message);}
    }
    function detach(j){
      if(!j?.dataset.from)return;
      commit(changes(l,d,null,j.dataset.jack),focusAfter?j.dataset.jack:null,'已从 '+j.getAttribute('aria-label')+' 拔下这根线。');
    }
    function hit(x,y){
      const el=document.elementFromPoint(x,y)?.closest('.wire-jack');
      return el&&board.contains(el)?el:null;
    }
    function aim(x,y){
      tip=local(x,y);
      const j=hit(x,y),oldEnd=gesture?.start;
      if(oldEnd?.dataset.from){
        anchor=j?.dataset.side==='source'?oldEnd:byKey.get(oldEnd.dataset.from);
      }
      hover=j&&j!==anchor&&j.dataset.side!==anchor.dataset.side?j:null;
      highlight();
    }
    function pan(){
      if(!gesture?.dragging)return;
      const {x,y}=gesture,r=scroll.getBoundingClientRect();
      if(y>=r.top&&y<=r.bottom&&scroll.scrollWidth>scroll.clientWidth){
        const speed=x>r.right-24?10:x<r.left+24?-10:0;
        if(speed){const old=scroll.scrollLeft;scroll.scrollLeft+=speed;if(old!==scroll.scrollLeft)aim(x,y);}
      }
      panFrame=requestAnimationFrame(pan);
    }
    board.addEventListener('pointerdown',e=>{
      const j=e.target.closest('.wire-jack');
      if(!j){
        if(anchor&&!gesture&&!e.target.closest('.wire-unit,.control-source,.control-in')){clear();notify(resting);}
        return;
      }
      if(!e.isPrimary||e.button!==0||gesture)return;
      e.preventDefault();focusAfter=false;j.focus({preventScroll:true});
      const prevAnchor=anchor;
      gesture={id:e.pointerId,start:j,prevAnchor,ox:e.clientX,oy:e.clientY,x:e.clientX,y:e.clientY,dragging:false};
      board.setPointerCapture(e.pointerId);
      if(!prevAnchor||prevAnchor.dataset.side===j.dataset.side)arm(j);
    });
    board.addEventListener('pointermove',e=>{
      if(!gesture||gesture.id!==e.pointerId)return;
      gesture.x=e.clientX;gesture.y=e.clientY;
      if(!gesture.dragging&&Math.hypot(e.clientX-gesture.ox,e.clientY-gesture.oy)>=4){
        gesture.dragging=true;arm(byKey.get(gesture.start.dataset.from)||gesture.start,'正在拖线，松手接到目标圆点。');panFrame=requestAnimationFrame(pan);
      }
      if(gesture.dragging)aim(e.clientX,e.clientY);
    });
    board.addEventListener('pointerup',e=>{
      if(!gesture||gesture.id!==e.pointerId)return;
      const g=gesture;gesture=null;cancelAnimationFrame(panFrame);
      if(board.hasPointerCapture(e.pointerId))board.releasePointerCapture(e.pointerId);
      if(g.dragging){
        const end=hit(e.clientX,e.clientY);
        if(g.start.dataset.from&&end?.dataset.side==='sink'&&end!==g.start){
          try{
            const cut=changes(l,d,null,g.start.dataset.jack);
            const join=changes(l,{...d,...cut},g.start.dataset.from,end.dataset.jack);
            commit({...cut,...join},null,'线头已移到 '+end.getAttribute('aria-label')+'。');
          }catch(error){clear();notify(error.message);}
        }else if(end&&end!==g.start){
          connect(g.start,end);
        }else{
          const under=document.elementFromPoint(e.clientX,e.clientY);
          clear();
          if(g.start.dataset.from&&board.contains(under)&&!under.closest('.wire-unit,.wire-jack,.control-source,.control-in'))detach(g.start);
          else notify(resting);
        }
      }else if(g.prevAnchor===g.start){
        clear();notify(resting);
      }else if(g.prevAnchor&&g.prevAnchor.dataset.side!==g.start.dataset.side){
        connect(g.prevAnchor,g.start);
      }else{
        const note=g.start.dataset.from?'已选中 '+g.start.getAttribute('aria-label')+'：点击出线端可改接，拖到空白处或按 Delete 键可拔线。':'';
        arm(g.start,note);
      }
    });
    function cancelWire(){gesture=null;cancelAnimationFrame(panFrame);clear();notify(resting);}
    board.addEventListener('pointercancel',cancelWire);
    board.addEventListener('lostpointercapture',e=>{if(gesture?.id===e.pointerId)cancelWire();});
    board.addEventListener('click',e=>{
      const j=e.target.closest('.wire-jack');
      if(j&&e.detail===0){
        focusAfter=true;
        if(anchor===j){clear();notify(resting);}
        else if(anchor)connect(anchor,j);
        else arm(j);
      }
    });
    root.addEventListener('keydown',e=>{
      if(e.key==='Escape')cancelWire();
      if(['Backspace','Delete'].includes(e.key)&&e.target.closest('.wire-jack')?.dataset.from){e.preventDefault();focusAfter=true;detach(e.target.closest('.wire-jack'));}
    });
    DragParts.bindSwitches(root,(i,value)=>{
      const inputs=[...(d.input||l.inputs.map(()=>0))];
      inputs[i]=value;
      commit({input:inputs},null,'开关 '+l.inputs[i]+' 已拨到 '+value+'。');
      document.querySelector('[data-switch="'+i+'"]')?.focus({preventScroll:true});
    });
    const cancelPart=DragParts.bindGates(root,d,draw,commit);
    function resize(){if(nav)nav.hidden=scroll.scrollWidth<=scroll.clientWidth+1;draw();}
    const observer=new ResizeObserver(resize);observer.observe(board);observer.observe(scroll);resize();
    function showPairHint(show){
      if(!step)return;
      guideVisible=show;
      const help=root.querySelector('.pair-help');
      help.setAttribute('aria-expanded',String(show));
      help.textContent=show?'收起提示':PairGuide.buttonLabel(step);
      root.querySelector('.pair-reason').hidden=!show;
      if(step.kind==='wire'){
        byKey.get(step.from)?.classList.toggle('pair-from',show);
        byKey.get(step.to)?.classList.toggle('pair-to',show);
      }else{
        const control=step.kind==='add'?root.querySelector('[data-add="'+step.gate+'"]'):root.querySelector('[data-switch="'+step.switchIndex+'"]');
        control?.classList.toggle('pair-mark',show);
      }
      draw();
    }
    root.querySelector('[data-arrange]')?.addEventListener('click',()=>{
      commit({nodes:CircuitCourse.matches(l)?CircuitCourse.layout(l,d):PairGuide.layout(d,true)},null,'已按信号从左到右排列元件。');
      document.querySelector('#bench [data-arrange]')?.focus({preventScroll:true});
    });
    mounted={showPairHint,disconnect(){observer.disconnect();cancelAnimationFrame(panFrame);cancelPart();}};
  }
  window.Wiring={circuit,controlBoard,changes,mount,unmount,showPairHint:show=>mounted?.showPairHint(show)};
})();
