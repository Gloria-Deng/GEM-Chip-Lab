// RV32I 的汇编、机器字译码和单步执行共享同一张指令表。
(() => {
  const spec = {};
  function family(format, opcode, names) {
    names.forEach(([name, f3 = 0, f7 = 0]) => { spec[name] = {name,format,opcode,f3,f7}; });
  }
  family('R',0x33,[['add'],['sub',0,32],['sll',1],['slt',2],['sltu',3],['xor',4],['srl',5],['sra',5,32],['or',6],['and',7]]);
  family('I',0x13,[['addi'],['slti',2],['sltiu',3],['xori',4],['ori',6],['andi',7]]);
  family('shift',0x13,[['slli',1],['srli',5],['srai',5,32]]);
  family('load',0x03,[['lb'],['lh',1],['lw',2],['lbu',4],['lhu',5]]);
  family('store',0x23,[['sb'],['sh',1],['sw',2]]);
  family('branch',0x63,[['beq'],['bne',1],['blt',4],['bge',5],['bltu',6],['bgeu',7]]);
  family('J',0x6f,[['jal']]);
  family('jalr',0x67,[['jalr']]);
  family('U',0x37,[['lui']]);
  family('U',0x17,[['auipc']]);
  family('fence',0x0f,[['fence']]);
  family('system',0x73,[['ecall'],['ebreak']]);
  const aliases = 'zero ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6'.split(' ');
  function reg(name) {
    const t = (name || '').toLowerCase();
    if (/^x([0-9]|[12][0-9]|3[01])$/.test(t)) return +t.slice(1);
    if (t === 'fp') return 8;
    const i = aliases.indexOf(t);
    if (i < 0) throw Error('无法识别寄存器「'+(name || '空')+'」。请用 x0 到 x31 或 a0、sp 等名字。');
    return i;
  }
  function numeric(s) {
    if (!/^[+-]?(?:0x[\da-f]+|0b[01]+|\d+)$/i.test(s || '')) throw Error('请填写整数，当前为「'+(s || '空')+'」。');
    return (String(s).startsWith('-') ? -1 : 1) * Number(String(s).replace(/^[+-]/,''));
  }
  function bounded(value,min,max,what) {
    if (!Number.isSafeInteger(value) || value<min || value>max) throw Error(what+'应在 '+min+' 到 '+max+' 之间。');
    return value;
  }
  const sign = (v,n) => (v << (32-n)) >> (32-n);
  const hex = n => '0x'+(n>>>0).toString(16).padStart(8,'0');
  function assemble(source) {
    let pc=0;
    const labels=new Map(), entries=[];
    function expandLine(text) {
      const parts=text.toLowerCase().match(/^[\w.]+/);
      if(!parts) return [text];
      const op=parts[0], rest=text.slice(op.length).trim().replace(/\s+\(/g,'(');
      const a=rest?rest.split(/[\s,]+/):[];
      if(op==='li'&&a.length===2){
        try{
          const imm=numeric(a[1]);
          if(Number.isSafeInteger(imm)&&(imm<-2048||imm>2047)&&imm>=-2147483648&&imm<=4294967295){
            const s32=imm|0, lo=sign(s32&0xfff,12), hi=((s32-lo)>>>12)&0xfffff;
            const out=['lui '+a[0]+', 0x'+hi.toString(16)];
            if(lo!==0)out.push('addi '+a[0]+', '+a[0]+', '+lo);
            return out;
          }
        }catch{}
      }
      return [text];
    }
    source.split(/\r?\n/).forEach((raw,line)=>{
      let s=raw.replace(/[#;].*$/,'').trim();
      while (/^[\w.$\u4e00-\u9fff]+:/.test(s)) {
        const end=s.indexOf(':'), label=s.slice(0,end);
        if(labels.has(label)) throw Error('第 '+(line+1)+' 行标签重复：'+label);
        labels.set(label,pc);s=s.slice(end+1).trim();
      }
      if(!s) return;
      for(const expanded of expandLine(s)){
        entries.push({pc,line:line+1,text:expanded});pc+=4;
      }
    });
    for(const e of entries){
      try {e.word=encode(e.text,e.pc,labels);}
      catch(err){throw Error('第 '+e.line+' 行 · '+err.message);}
    }
    return entries;
  }
  function encode(text,pc,labels) {
    const parts=text.toLowerCase().match(/^[\w.]+/);
    if(!parts) throw Error('缺少指令名。');
    let op=parts[0], rest=text.slice(op.length).trim().replace(/\s+\(/g,'('), a=rest?rest.split(/[\s,]+/):[];
    if(op === 'ret' && !a.length){op='jalr';a=['x0','0(ra)'];}
    else if(op === 'nop' && !a.length){op='addi';a=['x0','x0','0'];}
    else if(op === 'mv' && a.length===2){op='addi';a.push('0');}
    else if(op === 'neg' && a.length===2){op='sub';a.splice(1,0,'x0');}
    else if(op === 'not' && a.length===2){op='xori';a.push('-1');}
    else if(op === 'j' && a.length===1){op='jal';a.unshift('x0');}
    else if(op === 'li' && a.length===2){op='addi';a.splice(1,0,'x0');}
    else if((op === 'beqz' || op === 'bnez') && a.length===2){op=op==='beqz'?'beq':'bne';a.splice(1,0,'x0');}
    const s=spec[op];
    if(!s)throw Error('没有指令「'+op+'」。可打开学习手册查助记符。');
    let {format,opcode,f3,f7}=s,rd=0,r1=0,r2=0,imm=0;
    function count(n){if(a.length!==n)throw Error(op+' 需要 '+n+' 个操作数，当前有 '+a.length+' 个。');}
    function offset(v,bits) {
      let n=labels.has(v)?labels.get(v)-pc:numeric(v);
      bounded(n,-(2**(bits-1)),2**(bits-1)-1,'跳转偏移');
      if(n%2)throw Error('跳转偏移必须是偶数。');
      return n;
    }
    function addr(t){
      const m=/^([^()]*)\(([^()]+)\)$/.exec(t);
      if(!m)throw Error('地址应写成 偏移(基址)，例如 4(x1)。');
      r1=reg(m[2]);imm=bounded(numeric(m[1]||'0'),-2048,2047,'地址偏移');
    }
    if(format==='system'){count(0);return op==='ebreak'?0x00100073:0x00000073;}
    if(format==='fence'){
      if(!a.length)return 0x0ff0000f;
      count(2);
      const mask=w=>{if(!/^[iorw]+$/.test(w))throw Error('fence 访问类别可用 i、o、r、w。');return [...w].reduce((v,c)=>v|({i:8,o:4,r:2,w:1}[c]),0);};
      return ((mask(a[0])<<24)|(mask(a[1])<<20)|opcode)>>>0;
    }
    if(format==='R'){count(3);rd=reg(a[0]);r1=reg(a[1]);r2=reg(a[2]);return ((f7<<25)|(r2<<20)|(r1<<15)|(f3<<12)|(rd<<7)|opcode)>>>0;}
    if(format==='I'||format==='shift'){
      count(3);rd=reg(a[0]);r1=reg(a[1]);imm=numeric(a[2]);
      if(format==='shift')imm=bounded(imm,0,31,'移位量')|(f7<<5);
      else bounded(imm,-2048,2047,'立即数');
    }
    if(format==='load'||format==='jalr'){
      if(format==='jalr'&&a.length===3){rd=reg(a[0]);r1=reg(a[1]);imm=bounded(numeric(a[2]),-2048,2047,'地址偏移');}
      else {count(2);rd=reg(a[0]);addr(a[1]);}
    }
    if(['I','shift','load','jalr'].includes(format))return ((imm<<20)|(r1<<15)|(f3<<12)|(rd<<7)|opcode)>>>0;
    if(format==='store'){
      count(2);r2=reg(a[0]);addr(a[1]);
      return (((imm>>5)<<25)|(r2<<20)|(r1<<15)|(f3<<12)|((imm&31)<<7)|opcode)>>>0;
    }
    if(format==='branch'){
      count(3);r1=reg(a[0]);r2=reg(a[1]);imm=offset(a[2],13);
      return (((imm&0x1000)<<19)|((imm&0x7e0)<<20)|(r2<<20)|(r1<<15)|(f3<<12)|((imm&30)<<7)|((imm&0x800)>>4)|opcode)>>>0;
    }
    if(format==='J'){
      if(a.length===1)a.unshift('ra');
      count(2);rd=reg(a[0]);imm=offset(a[1],21);
      return (((imm&0x100000)<<11)|((imm&0x7fe)<<20)|((imm&0x800)<<9)|(imm&0xff000)|(rd<<7)|opcode)>>>0;
    }
    count(2);rd=reg(a[0]);imm=bounded(numeric(a[1]),-524288,1048575,'高 20 位立即数');
    return ((imm<<12)|(rd<<7)|opcode)>>>0;
  }
  function decode(w) {
    const opcode=w&127,f3=(w>>>12)&7,f7=w>>>25;
    const s=Object.values(spec).find(s=>{
      if(s.opcode!==opcode)return false;
      if(s.format==='system')return w===(s.name==='ebreak'?0x100073:0x73);
      if(s.format==='U'||s.format==='J')return true;
      if(s.f3!==f3)return false;
      return !['R','shift'].includes(s.format)||s.f7===f7;
    });
    if(!s)throw Error('无法译码 '+hex(w));
    const f=s.format;
    const rd=['R','I','shift','load','jalr','J','U'].includes(f)?(w>>>7)&31:null;
    const rs1=['R','I','shift','load','store','branch','jalr'].includes(f)?(w>>>15)&31:null;
    const rs2=['R','store','branch'].includes(f)?(w>>>20)&31:null;
    let imm=w>>20;
    if(f==='shift')imm=(w>>>20)&31;
    if(f==='store')imm=sign(((w>>>25)<<5)|((w>>>7)&31),12);
    if(f==='branch')imm=sign(((w>>>31)<<12)|(((w>>>7)&1)<<11)|(((w>>>25)&63)<<5)|(((w>>>8)&15)<<1),13);
    if(f==='J')imm=sign(((w>>>31)<<20)|(((w>>>12)&255)<<12)|(((w>>>20)&1)<<11)|(((w>>>21)&1023)<<1),21);
    if(f==='U')imm=w&0xfffff000;
    return {op:s.name,format:f,rd,rs1,rs2,imm};
  }
  const defaultHardware = {add:(a,b)=>(a+b)|0,mux:(a,b,s)=>s?b:a};
  function machine(program, initial = {}, hardware=defaultHardware){
    const m={program,regs:new Int32Array(32),mem:new DataView(new ArrayBuffer(65536)),pc:0,steps:0,trace:[],done:program.length===0,hardware};
    for(const [key,val] of Object.entries(initial.regs||{})){const i=reg(key);if(i)m.regs[i]=val;}
    for(const [key,val] of Object.entries(initial.mem||{}))m.mem.setInt32(+key,val,true);
    return m;
  }
  const controls = {
    addi:['imm','add','alu','off'],lw:['imm','add','mem','off'],
    sw:['imm','add','none','on'],beq:['rs2','sub','none','off']
  };
  function step(m,overrides={}){
    if(m.done)return;
    const e=m.program[m.pc/4];
    if(!e)throw Error('取指地址 '+hex(m.pc)+' 没有指令。');
    const d=decode(e.word),{op,format,rd,rs1,rs2,imm}=d;
    const a=m.regs[rs1]||0,b=m.regs[rs2]||0,hw=m.hardware;
    let value=0,write=rd!==null,next=(m.pc+4)>>>0,taken=false,note='';
    function access(address,size){
      const addr=address>>>0;
      if(addr%size)throw Error('地址 '+hex(addr)+' 未按 '+size+' 字节对齐。');
      if(addr+size>m.mem.byteLength)throw Error('地址 '+hex(addr)+' 超过实验数据内存（64 KiB）。');
      return addr;
    }
    if(controls[op]){
      const [src,alu,wb,store]=overrides[op]||controls[op];
      const y=hw.mux(b,imm,src==='imm');
      const result=alu==='add'?hw.add(a,y):hw.add(a,(~y+1)|0);
      let loaded=0;
      if(wb==='mem') {const addr=access(result,4);loaded=m.mem.getInt32(addr,true);note='读取 '+hex(addr)+' → '+loaded;}
      if(store==='on'){const addr=access(result,4);m.mem.setInt32(addr,b,true);note='写入 '+hex(addr)+' ← '+b;}
      write=wb!=='none'&&rd!==null;
      value=hw.mux(result,loaded,wb==='mem');
      if(op==='beq')taken=result===0;
    } else if(format==='R'||format==='I'||format==='shift'){
      const v=format==='R'?b:imm;
      switch(op){
        case 'add':value=hw.add(a,v);break;
        case 'sub':value=hw.add(a,(~v+1)|0);break;
        case 'xor':case 'xori':value=a^v;break;
        case 'or':case 'ori':value=a|v;break;
        case 'and':case 'andi':value=a&v;break;
        case 'sll':case 'slli':value=a<<(v&31);break;
        case 'srl':case 'srli':value=a>>>(v&31);break;
        case 'sra':case 'srai':value=a>>(v&31);break;
        case 'slt':case 'slti':value=+(a<v);break;
        case 'sltu':case 'sltiu':value=+((a>>>0)<(v>>>0));break;
      }
    } else if(format==='load'||format==='store'){
      const width=op.includes('b')?1:2,addr=access(hw.add(a,imm),width);
      if(format==='store'){
        if(width===1)m.mem.setInt8(addr,b);else m.mem.setInt16(addr,b,true);
        note='写入 '+hex(addr);
      }else{
        if(width===1)value=op==='lbu'?m.mem.getUint8(addr):m.mem.getInt8(addr);
        else value=op==='lhu'?m.mem.getUint16(addr,true):m.mem.getInt16(addr,true);
        note='读取 '+hex(addr)+' → '+value;
      }
    } else if(format==='branch'){
      taken=({bne:a!==b,blt:a<b,bge:a>=b,bltu:(a>>>0)<(b>>>0),bgeu:(a>>>0)>=(b>>>0)})[op];
    } else if(format==='U'){value=op==='lui'?imm:hw.add(m.pc,imm);}
    else if(format==='J'||format==='jalr'){
      value=next;taken=true;next=format==='J'?hw.add(m.pc,imm)>>>0:(hw.add(a,imm)&~1)>>>0;
    } else if(op==='ecall')throw Error('ECALL 请求执行环境服务。实验机尚未安装系统调用处理程序。');
    else if(op==='ebreak'){m.done=true;next=m.pc;note='断点停机';}
    if(format==='branch'&&taken)next=hw.add(m.pc,imm)>>>0;
    if(next%4)throw Error('下一条指令地址 '+hex(next)+' 未按 4 字节对齐。');
    if(write&&rd!==0)m.regs[rd]=value;
    const record={...d,pc:m.pc,text:e.text,word:e.word,taken,note:note||(write&&rd!==0?'x'+rd+' ← '+(value|0):'PC → '+hex(next))};
    m.trace.push(record);m.pc=next;m.steps++;
    if(next===m.program.length*4)m.done=true;
    return record;
  }
  function run(m,overrides={},limit=10000){
    let count=0;
    while(!m.done&&count<limit){step(m,overrides);count++;}
    if(!m.done)throw Error('已执行 '+limit+' 条指令。请逐条检查分支条件和循环变量。');
    return m;
  }
  window.RV={assemble,decode,machine,step,run,hex,reg,spec,aliases,controls,defaultHardware};
})();
