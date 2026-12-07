import { instruction, algebra } from '../engine/pipeline.js';

const independent = [
  instruction("addi", "addi x1, x0, 3", 1, 0),
  instruction("addi", "addi x2, x0, 5", 2, 0),
  instruction("xor", "xor x5, x3, x4", 5, 3, 4),
];
const readAndUse = [
  instruction("lw", "lw x3, 0(x1)", 3, 1),
  instruction("add", "add x4, x3, x2", 4, 3, 2),
  instruction("addi", "addi x7, x0, 1", 7, 0),
];
const rescheduled = [readAndUse[0], readAndUse[2], readAndUse[1]];
const takenBranch = [
  instruction("beq", "beq x1, x1, target", null, 1, 1, true),
  instruction("addi", "target: addi x2, x0, 7", 2, 0),
  instruction("addi", "addi x4, x0, 1", 4, 0),
];

export const pipelineLessons = [
  {
    id: "pipe-stages", chapter: "pipeline", type: "pipeline-lab", title: "谁和谁在同一拍",
    goal: "逐拍观察三条独立指令，找出第三拍正在 EX 的指令。",
    lesson: "五级分别是取指 IF、译码 ID、执行 EX、访存 MEM、写回 WB。第一条指令要五拍才走完，从第二拍起就可以重叠处理下一条。",
    bridge: "对应 B4「指令流水线」。本关使用同拍写回可读的顺序单发模型。",
    hints: ["先点两次下一拍。", "第三拍时前三段都有指令。", "第一条第 1 拍取指、第 2 拍译码、第 3 拍执行。"],
    code: independent, question: "第 3 拍，哪条指令位于 EX？", choices: ["第 1 条", "第 2 条", "第 3 条"], metric: "ex",
  },
  {
    id: "pipe-raw", chapter: "pipeline", type: "pipeline-lab", title: "等寄存器写回",
    goal: "关闭转发，逐拍统计 RAW 数据依赖造成的停顿。",
    lesson: "第二条要读第一条刚算的 x3，这种先写后读依赖称为 RAW。关闭转发时，ID 最早只能在生产者 WB 的同一拍取到新值。",
    bridge: "对应 B4「数据冒险」。观察被挡住的 ID，以及 EX 下一拍的空位。",
    hints: ["观察第 3 至第 5 拍。", "找第二行的 ID停，IF停表示前端跟着等待。", "第 3、4 拍等待 x3，第 5 拍可以从寄存器读。"],
    code: algebra, forwarding: false, question: "出现了几个数据停顿周期？", metric: "stalls",
  },
  {
    id: "pipe-forward", chapter: "pipeline", type: "pipeline-lab", title: "提前把结果递过去",
    goal: "打开转发，比较同一程序节省的周期数。",
    lesson: "ALU 在 EX 末尾已经得到结果。开启转发后，下一条指令在下一拍进入 EX 时可直接使用这个值。",
    bridge: "对应 B4「减少数据冒险的阻塞」。本实验把可用结果直接接到下一拍的 EX。",
    hints: ["两张时间表使用同一组指令。", "先找关闭转发时的 ID停，再看开启转发时的同一位置。", "用关闭转发的总周期减去打开转发的总周期。"],
    code: algebra, compare: algebra, forwarding: false, compareForwarding: true,
    labels: ["关闭转发", "开启转发"], question: "开启转发节省几个周期？", metric: "saved",
  },
  {
    id: "pipe-load", chapter: "pipeline", type: "pipeline-lab", title: "取数据还来不及",
    goal: "开启转发，查看 lw 紧挨使用者时还要等几拍。",
    lesson: "lw 的 EX 只算地址。数据要等到 MEM 末尾才可转发，紧随其后的使用者可能提前到达 ID。",
    bridge: "对应 B4 的 load-use 冒险。本实验假定 MEM 访问固定用一拍。",
    hints: ["第 3 拍观察 lw 和 add 各在哪个阶段。", "就算开启转发，lw 在 EX 阶段还没有拿到数据。", "第 4 拍的 MEM 结束后，add 可以在第 5 拍进入 EX。"],
    code: readAndUse, question: "开启转发后还停顿几个周期？", metric: "stalls",
  },
  {
    id: "pipe-branch", chapter: "pipeline", type: "pipeline-lab", title: "分支走错怎么办",
    goal: "观察跳转指令决定改变 PC 时，被冲刷的阶段。",
    lesson: "默认沿顺序路径取指，分支到 EX 末尾才确认是否跳转。确认跳转时，丢掉错误路径中的候选指令，下一拍从目标地址重新取指。",
    bridge: "对应 B4「控制冒险」。表中顺序路候选只演示占用位置，冲刷后没有写回。",
    hints: ["第 3 拍分支到了 EX。", "× 代表这条顺序路径指令的效果被取消。", "分支比两条顺序路候选更早进入流水线，它们已分别到达 ID 和 IF。"],
    code: takenBranch, question: "分支确认跳转时，清除哪两个阶段中的候选指令？",
    choices: ["IF 与 ID", "ID 与 EX", "MEM 与 WB"], metric: "flushed",
  },
  {
    id: "pipe-reorder", chapter: "pipeline", type: "pipeline-lab", title: "同样的结果，更少的等待",
    goal: "比较两种等价指令顺序，选出停顿更少、CPI 更低的版本，并填写该版本的总周期。",
    lesson: "用一条与 lw、add 都无依赖的 addi 填进空档。程序使用它们的最终寄存器值，假定内存访问成功且片段没有外界介入。",
    bridge: "对应 B4「指令之间的顺序关系」和 B3 性能公式。可用同一个模型分析汇编实验中成功运行的指令。",
    hints: ["可以移动的指令写 x7，两条其他指令都不用 x7。", "把它放在 lw 与 add 之间，观察第 4 拍。", "先数 ID停，再把最后一条 WB 的拍数除以 3。"],
    code: readAndUse, compare: rescheduled, labels: ["原顺序", "重排后"], metric: "reorder",
    question: "哪种顺序的 CPI 更低？", followUp: "填写所选顺序的总周期数",
  },
  {
    id: "cache-local", chapter: "perf", type: "cache-lab", title: "一次装入一整块",
    goal: "逐次访问四个地址，观察同一块内的重复利用，统计访问总周期。",
    lesson: "直接映射缓存每组只有一个位置。首次请求装入整个块，因此同一块内另一个地址也可能随后命中。",
    bridge: "对应 B3「简易指令缓存」的地址拆分和空间局部性。",
    hints: ["先访问一项，观察这一项的块号和组号。", "0x00 与 0x04 属于同一个块。", "把每行的访问耗时相加；命中 1 拍，缺失 6 拍。"],
    addresses: [0x00, 0x04, 0x08, 0x0c], question: "这四次访问总共用几拍？", metric: "cycles",
  },
  {
    id: "cache-conflict", chapter: "perf", type: "cache-lab", title: "两个块抢同一组",
    goal: "先访问每个地址，再切换组数，选出此序列命中率更高的设计。",
    lesson: "两个不同块如果映射进同一组，后访问者会把先访问者替换掉。增加组数会改变组索引，也可能提高存储开销。",
    bridge: "对应 B3「降低 Conflict miss」与平均访问时间 AMAT。",
    hints: ["先观察两组时块 0、块 2 的组号。", "将组数改为四，重新访问全部地址。", "四组时前两次各装入一块，后两次可以命中。"],
    addresses: [0x00, 0x10, 0x00, 0x14], setOptions: [2, 4],
    question: "哪种设计在这个访问序列中命中率更高？", metric: "bestSet",
  },
  {
    id: "perf-period", chapter: "perf", type: "clock-lab", title: "周期少就一定快吗",
    goal: "比较两种电路在相同程序上的完成时间，选择更快的设计。",
    lesson: "总时间等于动态指令数乘 CPI 再乘时钟周期。这里的周期取各段组合延迟中的最大值，再加 0.1 ns 段间寄存器开销。",
    bridge: "对应 B2 的时序主题与 B3「性能公式和优化方向」。段延迟是练习用参数。",
    hints: ["两种电路执行的是同一组三条指令。", "观察两种电路各自最慢的一段，再加 0.1 ns。", "打开转发虽然节省两拍，但它的 EX 路径变长。"],
    question: "哪种设计运行完这三条指令的用时更短？",
  },
];
