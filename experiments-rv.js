(() => {
  const {register,options,bits,readings,panel,steps,binary}=Experiments;
  const hex=(v,width)=>v.toString(16).toUpperCase().padStart(width,'0');
  register('rv-byte-size',s=>{
    const n=s.n??2, groups=['0101','0011','1100','0110'].slice(0,n);
    return panel('把四位一组的数字拼成字节',options('取几组','n',n,[1,2,3,4]),
      readings([['拼起来',groups.join(' ')],['总位数',4*n],['分成字节',Math.floor(n/2)+' 个完整字节'+(n%2?'，余 4 位':'')]]));
  });
  register('rv-hex-prefix',s=>{
    const hi=s.hi??1,lo=s.lo??10;
    return panel('换一个十六进制数字',options('高位','hi',hi,[0,1,2])+options('低位','lo',lo,[[9,'9'],[10,'A'],[11,'B'],[15,'F']]),
      readings([['十六进制','0x'+hex(hi,1)+hex(lo,1)],['十进制',hi+' × 16 + '+lo+' = '+(hi*16+lo)]]));
  });
  register('rv-find-high-digits rv-read-addi',(s,l)=>{
    const field=l.id==='rv-find-high-digits';
    const base=field?0x313:0x513, imm=s.imm??(field?23:20);
    const word=imm*0x100000+base, d=RV.decode(word);
    return panel('改立即数，观察机器码的哪几位变化',options('立即数（十进制）','imm',imm,[1,20,23,26]),
      readings([['32 位机器码','0x'+hex(word,8)],['高 12 位',hex(word>>>20,3)],['译出的指令','addi x'+d.rd+', x'+d.rs1+', '+d.imm]]));
  });
  register('rv-read-one-line',s=>{
    const src=s.src??6, imm=s.imm??3;
    const m=RV.machine(RV.assemble('addi x10, x5, '+imm),{regs:{x5:src}}); RV.step(m);
    return panel('换两个输入，观察这条 addi 的结果',options('原来的 x5','src',src,[0,4,6,9])+options('立即数','imm',imm,[-1,1,3]),
      readings([['指令','addi x10, x5, '+imm],['执行后 x5',m.regs[5]],['执行后 x10',m.regs[10]]]));
  });
  register('rv-mask-by-hand',s=>{
    const mask=s.mask??15, data=0xb6, names=['7','6','5','4','3','2','1','0'];
    return panel('逐位改变掩码',bits('掩码的位号','mask',mask,names),
      readings([['原数',binary(data,8)],['掩码',binary(mask,8)],['按位与',binary(data&mask,8)]]));
  });
  register('rv-address-or-value',s=>{
    const addr=s.addr??100, memory={100:37,104:12,108:64};
    const m=RV.machine(RV.assemble('lw a1, 0(a0)'),{regs:{a0:addr},mem:memory}); RV.step(m);
    return panel('让寄存器指向不同的内存格',options('a0 里的地址','addr',addr,[100,104,108]),
      readings([['读取指令','lw a1, 0(a0)'],['读取位置','内存['+addr+']'],['读到 a1',m.regs[11]]]));
  });
  register('rv-next-word-address',s=>{
    const a=s.addr??260;
    return panel('移动到另一个四字节整数',options('起始地址','addr',a,[256,260,264]),
      readings([['这一个整数占用',[a,a+1,a+2,a+3].join('、')],['下一个整数从这里开始',a+4]]));
  });
  register('rv-byte-layout',s=>{
    const addr=s.addr??300, word=0x89abcdef;
    const m=RV.machine(RV.assemble('lbu a1, 0(a0)'),{regs:{a0:addr},mem:{300:word}}); RV.step(m);
    return panel('逐格读取同一个整数的四个字节',options('读取地址','addr',addr,[300,301,302,303]),
      readings([['内存中的字','0x'+hex(word,8)],['读到的字节','0x'+hex(m.regs[11],2)]]));
  });
  register('rv-follow-label',s=>{
    const a=s.a??0;
    const m=RV.machine(RV.assemble('beq a0, zero, empty\naddi a1, zero, 1\nempty: addi a1, zero, 0'),{regs:{a0:a}});
    RV.step(m);
    return panel('改变 a0，观察分支后取哪一行',options('a0 的值','a',a,[0,1,4]),
      readings([['比较',a+' 与 0 '+(a===0?'相等':'不相等')],['下一条 PC',m.pc],['将要执行',m.program[m.pc/4].text]]));
  });
  register('rv-count-one-pass rv-array-one-pass',(s,l)=>{
    const array=l.id==='rv-array-one-pass', max=array?1:2, n=s.step??0;
    const controls=steps('step',n,max,'执行一趟循环');
    const rows=[['剩余',max-n],['累计',6+n*(array?5:2)]];
    if(array)rows.unshift(['下一项地址',320+4*n]);
    rows.push(['回到循环开头',n===max?'剩余为 0，退出':'还有 '+(max-n)+' 项，继续']);
    return panel(array?'跟着地址和累计值走一趟':'一趟一趟地累计',controls,readings(rows));
  });
  register('rv-next-after-call rv-which-return-survives',(s,l)=>{
    const nested=l.id==='rv-which-return-survives', addr=s.addr??(nested?48:20), n=s.step??0;
    return panel('执行调用，看返回地址写到哪里',options('调用指令的地址','addr',addr,[20,48,64])+
      steps('step',n,1,'执行 jal'),readings([['PC',n?68:addr],['ra',n?addr+4:nested?24:0],
      ['这一步',n?'已跳到地址 68，返回时回到 '+(addr+4):'准备执行 jal ra, work，work 在地址 68']]));
  });
  register('rv-save-slot',s=>{
    const sp=s.sp??400,n=s.step??0, current=n?sp-16:sp;
    return panel('逐条观察栈指针和写入地址',options('初始 sp','sp',sp,[384,400,416])+steps('step',n,2,'执行下一条'),
      readings([['sp',current],['下一条',['addi sp, sp, -16','sw ra, 12(sp)','已执行完'][n]],['保存旧 ra 的位置',n===2?'内存['+(current+12)+']':'尚未写入']]));
  });
  register('rv-debug-last-term',s=>{
    const mode=s.mode??0;
    const term=3, sum=3+(mode===1?term:mode===2?term+1:0);
    return panel('试三种退出方式，比较累计值',options('最后一步','mode',mode,[[0,'直接退出'],[1,'先加当前项'],[2,'先把当前项加 1 再累加']]),
      readings([['此前已累计','1 + 2 = 3'],['本次计入',sum-3],['退出时累计',sum]]));
  });
})();
