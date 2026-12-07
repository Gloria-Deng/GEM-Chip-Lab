export const assemblyLessons = [
  {
    id: 'rv-read-addi',
    title: '读出第一条机器码',
    chapter: 'cpu',
    goal: '从地址 0 处的 RV32I 指令中读出立即数。',
    lesson: 'PC（程序计数器）保存要执行的指令的字节地址。取指是按 PC 读取指令，译码是根据指令的二进制位确定要做什么、读写哪里。RV32I 是 RISC-V 的 32 位基础整数指令集。本实验的每条指令占 4 字节，顺序执行时 PC 从 0 走到 4、8……',
    bridge: '取出的 32 位机器码送进译码器。addi 的第 31 至 20 位给出立即数，即直接写在指令里的常数。第 19 至 15 位给出源寄存器 rs1，第 11 至 7 位给出目标寄存器 rd。',
    hints: [
      '先找到 PC 指向的那一行，取出其中的八位十六进制数。',
      '每个十六进制数字占 4 位，最高 12 位就是最左边的三个数字。',
      '0x014 等于 1 × 16 + 4，填写十进制 20。'
    ],
    type: 'number',
    example: '地址 0 → 0x01400513\n地址 4 → 0x00100073',
    question: '当前 PC 为 0。这条 addi 的立即数是多少？请用十进制填写。',
    answer: 20
  },
  {
    id: 'rv-wire-addi',
    title: '接通加法和寄存器',
    chapter: 'cpu',
    goal: '为 addi 配置运算、寄存器写入和内存写入。',
    lesson: '寄存器是处理器内部保存数值的单元。addi rd, rs1, imm 读取源寄存器 rs1，把它与立即数 imm 相加，写入目标寄存器 rd。ALU（算术逻辑单元）负责加减和按位运算。执行 addi x10, x5, 4 时，若 x5 为 9，x10 应成为 13。',
    bridge: '数据通路是数据在寄存器、运算电路和内存之间经过的路径。译码产生的控制信号选择数据走哪条路径。这里 ALU 的第一个输入来自 rs1，第二个输入需要你选择。',
    hints: [
      '加法的第二个数就写在指令里。',
      '把和送到目标寄存器。运行这条指令时内存写入应关闭。',
      '从上往下，把立即数、相加、运算结果、关闭这四个出线端分别接到同一行右侧的进线端。'
    ],
    type: 'datapath',
    instruction: 'addi',
    cases: [
      { label: 'x5 = 9，加 4', regs: { x5: 9 }, imm: 4, expectRegs: { x10: 13 } },
      { label: 'x5 = 3，加 −5', regs: { x5: 3 }, imm: -5, expectRegs: { x10: -2 } }
    ]
  },
  {
    id: 'rv-first-addi',
    title: '写出第一条 addi',
    chapter: 'cpu',
    goal: '写一条 addi，使 a0 变成 20。',
    lesson: '汇编用人能读懂的文字表达机器指令。每行先写指令名，再写操作数。x0 读出来永远是 0，也叫 zero。a0 是 x10 的惯用名，以后会用它传递函数参数和返回值。编辑器中 # 后的文字是注释，ebreak 在本实验中让模拟器停止。',
    bridge: 'addi a0, zero, 20 对应第一关的机器码 0x01400513。译码器从指令中取出寄存器编号和 20，电路把 0 与 20 相加，再把结果写到 x10。',
    hints: [
      '从 zero 取 0，就能用加法写入一个常数。',
      'addi 依次写目标寄存器、源寄存器、立即数。',
      '在 ebreak 上面写 addi a0, zero, 20。'
    ],
    type: 'asm',
    starter: `# 在这里写一条 addi
ebreak`,
    cases: [{ label: '装入 20', expectRegs: { x10: 20 } }],
    solution: `addi a0, zero, 20
ebreak`
  },
  {
    id: 'rv-add-registers',
    title: '给寄存器里的数做运算',
    chapter: 'asm',
    goal: '求 a0 和 a1 的和，再减 1，结果放回 a0。输入 6 和 4 时结果为 9。',
    lesson: 'add rd, rs1, rs2 从两个寄存器取数做加法。a1 是 x11 的惯用名。addi 可以写负的立即数，例如 −1。目标也可以是源寄存器，CPU 先读取旧值，再写入新值。',
    bridge: 'add 和 addi 共用加法电路。译码后，电路分别为它们选择第二个源寄存器或立即数。',
    hints: [
      '题目给的数已经放在 a0 和 a1，直接读它们。',
      '可以先把和写回 a0，再在 a0 上减 1。',
      '在 ebreak 前依次写 add a0, a0, a1 和 addi a0, a0, -1。'
    ],
    type: 'asm',
    starter: `# a0 和 a1 已经装入输入值
# 先相加，再减 1
ebreak`,
    cases: [
      { label: '6 + 4 − 1', regs: { x10: 6, x11: 4 }, expectRegs: { x10: 9 } },
      { label: '2 + (−8) − 1', regs: { x10: 2, x11: -8 }, expectRegs: { x10: -7 } },
      { label: '0 + 1 − 1', regs: { x10: 0, x11: 1 }, expectRegs: { x10: 0 } }
    ],
    solution: `add a0, a0, a1
addi a0, a0, -1
ebreak`
  },
  {
    id: 'rv-bit-operations',
    title: '留下低四位，再左移',
    chapter: 'asm',
    goal: '取 a0 的最低四位，再把这四位向左移两位，将结果放回 a0。输入 0x3B 时应得到 0x2C。',
    lesson: 'andi rd, rs1, imm 把寄存器的每一位和立即数的对应位做与运算。用二进制 1111（十进制 15）做掩码，即只保留最低四位。slli rd, rs1, 2 将数值向左移动两位，低两位补 0。',
    bridge: '运算电路根据译码结果选择按位与或移位。写回仍然使用前面 addi 用过的寄存器通路。',
    hints: [
      '先处理最低四位，再移动它们。',
      '0x3B 的最低四位是 0xB，十进制是 11。移两位后是 44。',
      '在 ebreak 前依次写 andi a0, a0, 15 和 slli a0, a0, 2。'
    ],
    type: 'asm',
    starter: `# 第一步：只保留 a0 的最低四位
# 第二步：将结果向左移两位
ebreak`,
    cases: [
      { label: '0x3B → 0x2C', regs: { x10: 0x3b }, expectRegs: { x10: 0x2c } },
      { label: '0x90 → 0', regs: { x10: 0x90 }, expectRegs: { x10: 0 } },
      { label: '0x11F → 0x3C', regs: { x10: 0x11f }, expectRegs: { x10: 0x3c } }
    ],
    solution: `andi a0, a0, 15
slli a0, a0, 2
ebreak`
  },
  {
    id: 'rv-memory-word',
    title: '读出一个字，存到旁边',
    chapter: 'asm',
    goal: '从 a0 指向的地址读一个字，加 1，存到下一个字的位置。示例中地址 256 原值为 17，地址 260 应变成 18。',
    lesson: '内存按字节编址。RV32I 的一个字是 32 位，占 4 字节。lw rd, 偏移(基址寄存器) 从基址加偏移的地址读一个字。sw rs2, 偏移(基址寄存器) 把 rs2 的值写到对应地址。这里的字读写地址都是 4 的倍数。t0 即 x5，可暂存中间结果。',
    bridge: 'lw 和 sw 都用 ALU 计算地址。lw 把内存读出的值写入寄存器。sw 让内存写入来自 rs2 的值。',
    hints: [
      '读的地址是 a0 加 0，写的地址是 a0 加 4。',
      '用 t0 暂存读出的数，在 t0 上加 1。',
      '在 ebreak 前依次写 lw t0, 0(a0)、addi t0, t0, 1、sw t0, 4(a0)。'
    ],
    type: 'asm',
    starter: `# a0 中存的是起始地址
# 把下一个字写在起始地址之后 4 字节处
ebreak`,
    cases: [
      { label: '从 256 读 17，向 260 写 18', regs: { x10: 256 }, mem: { 256: 17, 260: 99 }, expectMem: { 256: 17, 260: 18 } },
      { label: '从 272 读 −8，向 276 写 −7', regs: { x10: 272 }, mem: { 272: -8, 276: 9 }, expectMem: { 272: -8, 276: -7 } },
      { label: '从 288 读 0，向 292 写 1', regs: { x10: 288 }, mem: { 288: 0, 292: 9 }, expectMem: { 288: 0, 292: 1 } }
    ],
    solution: `lw t0, 0(a0)
addi t0, t0, 1
sw t0, 4(a0)
ebreak`
  },
  {
    id: 'rv-wire-lw',
    title: '把内存读出的值写回',
    chapter: 'asm',
    goal: '为 lw 配置控制，使它算出地址并取回内存中的字。',
    lesson: '执行 lw x10, 4(x5) 时，若 x5 为 256，ALU 算出的值是地址 260。假设地址 260 的字为 37，真正写入 x10 的值是 37。',
    bridge: '寄存器写入端前的选择电路决定写入的数据来自哪里。addi 选择 ALU 的结果，lw 选择内存读出的数据。',
    hints: [
      '4 就是指令给出的地址偏移。',
      '沿着数据走一遍。ALU 计算地址，内存按地址取数，寄存器接收取出的数。',
      '从上往下，把立即数、相加、内存读数、关闭分别接到同一行右侧的进线端。'
    ],
    type: 'datapath',
    instruction: 'lw',
    cases: [
      { label: '256 + 4 → 地址 260 中的 37', regs: { x5: 256 }, imm: 4, mem: { 256: 99, 260: 37 }, expectRegs: { x10: 37 } },
      { label: '272 − 4 → 地址 268 中的 −9', regs: { x5: 272 }, imm: -4, mem: { 268: -9, 272: 88 }, expectRegs: { x10: -9 } }
    ]
  },
  {
    id: 'rv-little-endian',
    title: '看见一个字里的四个字节',
    chapter: 'asm',
    goal: '读出 a0 所指字的最低地址字节，写到同一个字的最高地址，再用 lw 将修改后的整字读入 a1。例 0x12345678 应变为 0x78345678。',
    lesson: '本实验按小端顺序存储，最低有效字节放在最低地址。0x12345678 从低地址到高地址排成 78、56、34、12。lbu 读一个字节，高 24 位补 0。sb 只把源寄存器最低 8 位写到指定字节。',
    bridge: '字节读写同样要先计算地址。内存接口根据地址取出目标字节，或只更新目标字节所在的位置。',
    hints: [
      '最低地址是 0(a0)，最高地址是 3(a0)。',
      '用 t0 暂存 lbu 读到的字节，再用 sb 写入偏移 3。',
      '在 ebreak 前依次写 lbu t0, 0(a0)、sb t0, 3(a0)、lw a1, 0(a0)。'
    ],
    type: 'asm',
    starter: `# 读取最低地址字节
# 将它复制到同一个字的最高地址，再读回整字
ebreak`,
    cases: [
      { label: '0x12345678 → 0x78345678', regs: { x10: 256 }, mem: { 256: 0x12345678 }, expectRegs: { x11: 0x78345678 }, expectMem: { 256: 0x78345678 } },
      { label: '0x010203EF → 0xEF0203EF', regs: { x10: 272 }, mem: { 272: 0x010203ef }, expectRegs: { x11: 0xef0203ef }, expectMem: { 272: 0xef0203ef } },
      { label: '0xAAFF1100 → 0x00FF1100', regs: { x10: 288 }, mem: { 288: 0xaaff1100 }, expectRegs: { x11: 0x00ff1100 }, expectMem: { 288: 0x00ff1100 } }
    ],
    solution: `lbu t0, 0(a0)
sb t0, 3(a0)
lw a1, 0(a0)
ebreak`
  },
  {
    id: 'rv-wire-beq',
    title: '让比较结果决定下一条指令',
    chapter: 'asm',
    goal: '为 beq 配置控制，使比较相等时跳转，比较不等时顺序执行。',
    lesson: 'beq rs1, rs2, 目标 比较两个寄存器。相等时 PC 改为跳转目标，否则改为 PC + 4。这就是条件分支。这里用 ALU 相减，差为 0 表示相等。',
    bridge: '分支偏移表示目标相对当前 PC 的距离。计算目标地址的加法与 ALU 做的减法各有一条路径。差是否为 0 决定下一次取指使用哪个地址。',
    hints: [
      '放进 ALU 比较的是两个寄存器里的值。',
      '减法结果用于判断分支是否跳转，两个写入端都关闭。',
      '从上往下，把 rs2、相减、不写入、关闭分别接到同一行右侧的进线端。'
    ],
    type: 'datapath',
    instruction: 'beq',
    cases: [
      { label: '在 PC 8 比较 7 和 7，跳到 20', regs: { x5: 7, x6: 7 }, pc: 8, imm: 12, expectPc: 20 },
      { label: '在 PC 8 比较 7 和 9，顺序到 12', regs: { x5: 7, x6: 9 }, pc: 8, imm: 12, expectPc: 12 }
    ]
  },
  {
    id: 'rv-branch',
    title: '写一个相等判断',
    chapter: 'asm',
    goal: '比较 a0 和 a1，相等时在 a0 里返回 1，不等时返回 0。输入 7 和 7 时应返回 1，输入 7 和 9 时应返回 0。',
    lesson: '标签是代码里给地址起的名字，例如 same:。beq a0, a1, same 在两数相等时跳到 same。bne 则在两数不等时跳转。标签本身不占指令字节。',
    bridge: '汇编器把标签转成分支所需的相对距离。CPU 执行时根据比较结果，在顺序地址和目标地址中选一个。',
    hints: [
      '先比较原来的 a0 和 a1，再为 a0 写结果。',
      '先写跳往 same 的分支。顺序路径写 0 后执行 ebreak，same 路径写 1。',
      '用 beq a0, a1, same 进入相等路径。不等路径写 addi a0, zero, 0，相等路径写 addi a0, zero, 1，两条路径各用 ebreak 停止。'
    ],
    type: 'asm',
    starter: `# 在这里比较 a0 和 a1
# 不等路径：设置结果
ebreak

same:
  # 相等路径：设置结果
  ebreak`,
    cases: [
      { label: '7 和 7', regs: { x10: 7, x11: 7 }, expectRegs: { x10: 1 } },
      { label: '7 和 9', regs: { x10: 7, x11: 9 }, expectRegs: { x10: 0 } },
      { label: '−3 和 −3', regs: { x10: -3, x11: -3 }, expectRegs: { x10: 1 } }
    ],
    solution: `  beq a0, a1, same
  addi a0, zero, 0
  ebreak

same:
  addi a0, zero, 1
  ebreak`
  },
  {
    id: 'rv-countdown',
    title: '循环执行 n 次',
    chapter: 'asm',
    goal: 'a0 给出非负次数 n。把 a1 从 0 开始，每轮加 2，共执行 n 轮。输入 3 时 a1 应为 6，输入 0 时 a1 应为 0。',
    lesson: '循环要决定何时进入、每次做什么、如何接近结束。这里用 a0 记剩余次数，每轮减 1。jal zero, loop 会跳回 loop，返回地址写到 zero 后被丢弃。',
    bridge: '每次跳回同一条指令，寄存器里保存的却是上一轮更新后的结果。程序靠分支改变 PC，靠寄存器保存进度。',
    hints: [
      '进入循环前把 a1 设为 0，先判断 a0 是否已经为 0。',
      '每次给 a1 加 2，再给 a0 加 −1，最后回到判断位置。',
      '在 loop 依次写 beq a0, zero, done、addi a1, a1, 2、addi a0, a0, -1、jal zero, loop。'
    ],
    type: 'asm',
    starter: `  addi a1, zero, 0
loop:
  # 检查次数，更新 a1 和 a0，再跳回 loop
done:
  ebreak`,
    cases: [
      { label: '3 次 → 6', regs: { x10: 3, x11: 99 }, expectRegs: { x11: 6 } },
      { label: '0 次 → 0', regs: { x10: 0, x11: 99 }, expectRegs: { x11: 0 } },
      { label: '8 次 → 16', regs: { x10: 8, x11: 99 }, expectRegs: { x11: 16 } }
    ],
    solution: `  addi a1, zero, 0
loop:
  beq a0, zero, done
  addi a1, a1, 2
  addi a0, a0, -1
  jal zero, loop
done:
  ebreak`
  },
  {
    id: 'rv-array-sum',
    title: '沿着地址遍历数组',
    chapter: 'program',
    goal: 'a0 是数组起始地址，a1 是元素个数。把所有 32 位整数加起来，结果放入 a0。示例数组 [3, −2, 7] 的和为 8。',
    lesson: '数组把同类型的元素连续存放。一个元素占 4 字节，访问下一个元素就把当前地址加 4。用一个寄存器指向待处理的元素，另一个记下剩余个数。空数组的和为 0。',
    bridge: '计算数组和的每一轮都要读内存，再把读出的值加到累计值。后面学流水线时，可以观察紧随 lw 的 add 何时能拿到这个数。',
    hints: [
      '可以让 a0 在循环中保存地址，用 t0 保存累计值，t1（x6）保存刚读到的元素。',
      '先判断 a1 是否为 0，再读数、累加、把 a0 加 4、把 a1 减 1，然后跳回循环。',
      '从 0(a0) 用 lw 读取 t1，累加用 add t0, t0, t1。在 done 用 addi a0, t0, 0 把结果放回 a0。'
    ],
    type: 'asm',
    starter: `  addi t0, zero, 0
loop:
  beq a1, zero, done
  # 读一个元素，累加，再走到下一项
  jal zero, loop
done:
  addi a0, t0, 0
  ebreak`,
    cases: [
      { label: '[3, −2, 7] → 8', regs: { x10: 256, x11: 3 }, mem: { 256: 3, 260: -2, 264: 7, 268: 99 }, expectRegs: { x10: 8 } },
      { label: '[−9, 2] → −7', regs: { x10: 296, x11: 2 }, mem: { 296: -9, 300: 2, 304: 99 }, expectRegs: { x10: -7 } },
      { label: '空数组 → 0', regs: { x10: 288, x11: 0 }, mem: { 288: 99 }, expectRegs: { x10: 0 } }
    ],
    solution: `  addi t0, zero, 0
loop:
  beq a1, zero, done
  lw t1, 0(a0)
  add t0, t0, t1
  addi a0, a0, 4
  addi a1, a1, -1
  jal zero, loop
done:
  addi a0, t0, 0
  ebreak`
  },
  {
    id: 'rv-call-return',
    title: '调用函数，再回到调用处',
    chapter: 'program',
    goal: '主程序调用 twice 函数。函数把传进 a0 的数翻倍，然后回主程序。主程序再给 a0 加 1。输入 5 时输出 11。',
    lesson: '调用约定规定参数、结果和返回地址放在哪里。整数的第一个参数和返回值常用 a0，ra（x1）保存返回地址。jal ra, twice 保存下一条指令的地址，再跳到 twice。jalr zero, 0(ra) 跳回 ra 所指的位置，作为函数返回。',
    bridge: '普通分支只选下一条地址。调用既更新 PC，又把 PC + 4 写进 ra。返回时，PC 取自 ra。',
    hints: [
      '先填写主程序的调用，再填写 twice 的翻倍和返回。',
      '用 add a0, a0, a0 将整数翻倍。',
      '主程序首行写 jal ra, twice。函数中依次写 add a0, a0, a0、jalr zero, 0(ra)。'
    ],
    type: 'asm',
    starter: `  # 调用 twice
  addi a0, a0, 1
  ebreak

twice:
  # 把 a0 翻倍，然后返回`,
    cases: [
      { label: '5 → 11', regs: { x10: 5 }, expectRegs: { x10: 11 } },
      { label: '−4 → −7', regs: { x10: -4 }, expectRegs: { x10: -7 } },
      { label: '0 → 1', regs: { x10: 0 }, expectRegs: { x10: 1 } }
    ],
    solution: `  jal ra, twice
  addi a0, a0, 1
  ebreak

twice:
  add a0, a0, a0
  jalr zero, 0(ra)`
  },
  {
    id: 'rv-save-return-address',
    title: '在栈里保存返回地址',
    chapter: 'program',
    goal: '补全 add_two，使它调用 inc 两次，然后回到主程序。主程序再加 10。输入 4 时输出 16，返回后 sp 应恢复为 512。',
    lesson: '栈是一段临时内存，后申请的空间先释放。sp（x2）保存栈顶地址。RISC-V 的标准整数调用约定要求栈向低地址增长，并以 16 字节对齐。add_two 的两次调用都会改写 ra，因此它需要先保存返回主程序的地址。',
    bridge: '嵌套调用把 jal、jalr 和内存读写连起来。先用 sw 把返回地址保存到内存，执行完内层函数后，再用 lw 恢复。',
    hints: [
      '先让 sp 减 16，给 add_two 留出自己的栈空间。',
      '在第一次 jal 前把 ra 写入 12(sp)。两次调用之后，从同一位置读回 ra，再让 sp 加 16。',
      '在两次 jal 前写 addi sp, sp, -16、sw ra, 12(sp)，两次 jal 后写 lw ra, 12(sp)、addi sp, sp, 16。'
    ],
    type: 'asm',
    starter: `  jal ra, add_two
  addi a0, a0, 10
  ebreak

add_two:
  # 申请栈空间并保存 ra
  jal ra, inc
  jal ra, inc
  # 恢复 ra 并释放栈空间
  jalr zero, 0(ra)

inc:
  addi a0, a0, 1
  jalr zero, 0(ra)`,
    cases: [
      { label: '4 → 16，sp 恢复为 512', regs: { x10: 4, x2: 512 }, expectRegs: { x10: 16, x2: 512 } },
      { label: '−12 → 0，sp 恢复为 512', regs: { x10: -12, x2: 512 }, expectRegs: { x10: 0, x2: 512 } },
      { label: '0 → 12，sp 恢复为 512', regs: { x10: 0, x2: 512 }, expectRegs: { x10: 12, x2: 512 } }
    ],
    solution: `  jal ra, add_two
  addi a0, a0, 10
  ebreak

add_two:
  addi sp, sp, -16
  sw ra, 12(sp)
  jal ra, inc
  jal ra, inc
  lw ra, 12(sp)
  addi sp, sp, 16
  jalr zero, 0(ra)

inc:
  addi a0, a0, 1
  jalr zero, 0(ra)`
  },
  {
    id: 'rv-series-debug',
    title: '调通数列求和程序',
    chapter: 'program',
    goal: '修复 sum_to，使它计算 1 + 2 + … + n。n 由 a0 提供且为非负整数，结果返回 a0，并由主程序写入 a1 指向的地址。n = 10 时得到 55，n = 0 时得到 0。',
    lesson: '先单步看 n = 1 时的 t0（当前要加的数）和 t1（到目前为止的和）。原程序在 t0 等于 n 时提前退出，漏掉了最后一项。n 为 0 时，应该在任何累加之前直接返回 0。',
    bridge: '单步执行时，每条分支都能从寄存器和 PC 的变化来解释。这段程序还可以用来观察流水线里 add 对前一条指令结果的依赖，以及分支跳转后取指地址如何改变。',
    hints: [
      '先用 n = 1 看循环第一条指令。为什么 t1 还为 0，程序就走到了 done？',
      '把 t0 等于 n 的判断放到累加之后。进入 loop 之前，把 n = 0 单独送到 done。',
      '初始化后加 beq a0, zero, done。loop 内先 add t1, t1, t0，再 beq t0, a0, done，之后递增 t0 并跳回 loop。'
    ],
    type: 'asm',
    starter: `  jal ra, sum_to
  sw a0, 0(a1)
  ebreak

sum_to:
  addi t0, zero, 1
  addi t1, zero, 0
loop:
  beq t0, a0, done
  add t1, t1, t0
  addi t0, t0, 1
  jal zero, loop
done:
  addi a0, t1, 0
  jalr zero, 0(ra)`,
    cases: [
      { label: 'n = 10 → 55，写入 256', regs: { x10: 10, x11: 256 }, mem: { 256: 100 }, expectRegs: { x10: 55 }, expectMem: { 256: 55 } },
      { label: 'n = 0 → 0，写入 272', regs: { x10: 0, x11: 272 }, mem: { 272: 100 }, expectRegs: { x10: 0 }, expectMem: { 272: 0 } },
      { label: 'n = 1 → 1，写入 288', regs: { x10: 1, x11: 288 }, mem: { 288: 100 }, expectRegs: { x10: 1 }, expectMem: { 288: 1 } },
      { label: 'n = 4 → 10，写入 304', regs: { x10: 4, x11: 304 }, mem: { 304: 100 }, expectRegs: { x10: 10 }, expectMem: { 304: 10 } }
    ],
    solution: `  jal ra, sum_to
  sw a0, 0(a1)
  ebreak

sum_to:
  addi t0, zero, 1
  addi t1, zero, 0
  beq a0, zero, done
loop:
  add t1, t1, t0
  beq t0, a0, done
  addi t0, t0, 1
  jal zero, loop
done:
  addi a0, t1, 0
  jalr zero, 0(ra)`
  }
];
