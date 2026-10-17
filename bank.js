/*!
 * 内置示例题库（20 题）
 *
 * 数据结构：
 *   {
 *     id:       string  唯一标识，跨题库内唯一即可
 *     type:     'single' | 'multiple' | 'judge'
 *     stem:     string  题干
 *     options:  [{ key: 'A', text: '...' }, ...]   判断题固定 A=正确 / B=错误
 *     answer:   ['C']   多选按字母序，如 ['A','B','D']
 *     analysis: string  解析
 *     tag:      string  可选，考点标签
 *   }
 *
 * 想换成自己的题库有两种方式：
 *   1. 直接改这个文件，重新加载页面即可；
 *   2. 在 App 的设置页用「导入题库」上传 JSON / CSV，不用重新打包。
 */
window.QUESTION_BANK = [
  {
    id: 's001',
    type: 'single',
    stem: '我国现行宪法是哪一年通过的？',
    options: [
      { key: 'A', text: '1954 年' },
      { key: 'B', text: '1978 年' },
      { key: 'C', text: '1982 年' },
      { key: 'D', text: '2018 年' }
    ],
    answer: ['C'],
    analysis: '我国现行宪法是 1982 年 12 月 4 日第五届全国人民代表大会第五次会议通过的，此后经过多次修正，但仍是 1982 年宪法的延续。1954 年宪法是新中国第一部宪法，1978 年宪法是过渡性宪法，2018 年是第五次修正。',
    tag: '宪法'
  },
  {
    id: 's002',
    type: 'single',
    stem: '我国的国家最高权力机关是：',
    options: [
      { key: 'A', text: '国务院' },
      { key: 'B', text: '全国人民代表大会' },
      { key: 'C', text: '最高人民法院' },
      { key: 'D', text: '中国人民政治协商会议' }
    ],
    answer: ['B'],
    analysis: '宪法规定，全国人民代表大会是最高国家权力机关，它的常设机关是全国人民代表大会常务委员会。国务院是最高国家行政机关，最高人民法院是最高审判机关，政协是爱国统一战线组织，都不是权力机关。',
    tag: '宪法'
  },
  {
    id: 's003',
    type: 'single',
    stem: '光在真空中的传播速度约为：',
    options: [
      { key: 'A', text: '3×10⁵ 千米/秒' },
      { key: 'B', text: '3×10⁶ 千米/秒' },
      { key: 'C', text: '3×10⁴ 千米/秒' },
      { key: 'D', text: '3×10⁸ 千米/秒' }
    ],
    answer: ['A'],
    analysis: '光速约为每秒 30 万千米，即 3×10⁵ 千米/秒（等价于 3×10⁸ 米/秒）。选项 D 的单位是千米/秒，数值大了三个数量级，属于单位与数值不匹配的干扰项。',
    tag: '常识'
  },
  {
    id: 's004',
    type: 'single',
    stem: '下列不属于我国古代四大发明的是：',
    options: [
      { key: 'A', text: '造纸术' },
      { key: 'B', text: '指南针' },
      { key: 'C', text: '火药' },
      { key: 'D', text: '地动仪' }
    ],
    answer: ['D'],
    analysis: '四大发明指造纸术、印刷术、火药、指南针。地动仪是东汉张衡发明的测震仪器，虽然也是重要科技成果，但不属于四大发明之列。',
    tag: '常识'
  },
  {
    id: 's005',
    type: 'single',
    stem: '一年中北半球白昼最长的节气是：',
    options: [
      { key: 'A', text: '春分' },
      { key: 'B', text: '夏至' },
      { key: 'C', text: '秋分' },
      { key: 'D', text: '冬至' }
    ],
    answer: ['B'],
    analysis: '夏至日太阳直射北回归线，北半球各地昼长达到全年最大值。春分与秋分昼夜平分，冬至则是北半球白昼最短的一天。',
    tag: '常识'
  },
  {
    id: 's006',
    type: 'single',
    stem: '计算机中 1 GB 等于多少 MB？',
    options: [
      { key: 'A', text: '100' },
      { key: 'B', text: '512' },
      { key: 'C', text: '1000' },
      { key: 'D', text: '1024' }
    ],
    answer: ['D'],
    analysis: '按二进制换算，1 GB = 1024 MB，1 MB = 1024 KB。选项 C 的 1000 是十进制近似值，存储厂商标称容量时常用，但操作系统显示按 1024 换算。',
    tag: '计算机'
  },
  {
    id: 's007',
    type: 'single',
    stem: '下列属于可再生能源的是：',
    options: [
      { key: 'A', text: '煤炭' },
      { key: 'B', text: '石油' },
      { key: 'C', text: '太阳能' },
      { key: 'D', text: '天然气' }
    ],
    answer: ['C'],
    analysis: '太阳能属于可再生能源，取之不尽。煤炭、石油、天然气都是化石能源，形成需要数百万年，属于不可再生能源。',
    tag: '常识'
  },
  {
    id: 's008',
    type: 'single',
    stem: '人体最大的器官是：',
    options: [
      { key: 'A', text: '肝脏' },
      { key: 'B', text: '皮肤' },
      { key: 'C', text: '肺' },
      { key: 'D', text: '大脑' }
    ],
    answer: ['B'],
    analysis: '皮肤覆盖全身，成人皮肤总面积约 1.5–2 平方米，是人体面积和重量都最大的器官。肝脏是最大的内脏器官，但不是最大的器官。',
    tag: '常识'
  },

  {
    id: 'm001',
    type: 'multiple',
    stem: '下列属于我国基本国策的有：',
    options: [
      { key: 'A', text: '计划生育' },
      { key: 'B', text: '环境保护' },
      { key: 'C', text: '对外开放' },
      { key: 'D', text: '节约资源' }
    ],
    answer: ['A', 'B', 'C', 'D'],
    analysis: '计划生育、环境保护、对外开放、节约资源都是我国的基本国策。基本国策是对全国经济社会发展具有全局性、长期性指导意义的重大政策，四项均属此类。',
    tag: '政治'
  },
  {
    id: 'm002',
    type: 'multiple',
    stem: '下列属于我国直辖市的有：',
    options: [
      { key: 'A', text: '北京' },
      { key: 'B', text: '上海' },
      { key: 'C', text: '广州' },
      { key: 'D', text: '重庆' }
    ],
    answer: ['A', 'B', 'D'],
    analysis: '我国现有四个直辖市：北京、天津、上海、重庆。广州是广东省省会，属于副省级市，不是直辖市。本题选项未列天津，故选 A、B、D。',
    tag: '地理'
  },
  {
    id: 'm003',
    type: 'multiple',
    stem: '下列属于计算机输入设备的有：',
    options: [
      { key: 'A', text: '键盘' },
      { key: 'B', text: '鼠标' },
      { key: 'C', text: '显示器' },
      { key: 'D', text: '扫描仪' }
    ],
    answer: ['A', 'B', 'D'],
    analysis: '键盘、鼠标、扫描仪都是把外部信息送入计算机的设备，属于输入设备。显示器把计算机处理结果呈现给用户，属于输出设备。',
    tag: '计算机'
  },
  {
    id: 'm004',
    type: 'multiple',
    stem: '下列属于可再生能源的有：',
    options: [
      { key: 'A', text: '风能' },
      { key: 'B', text: '水能' },
      { key: 'C', text: '核能' },
      { key: 'D', text: '太阳能' }
    ],
    answer: ['A', 'B', 'D'],
    analysis: '风能、水能、太阳能都可在自然循环中持续补充，属于可再生能源。核能依赖铀等矿物燃料，储量有限且不可再生，通常单列为「新能源」而非可再生能源。',
    tag: '常识'
  },
  {
    id: 'm005',
    type: 'multiple',
    stem: '下列属于我国四大古典名著的有：',
    options: [
      { key: 'A', text: '《红楼梦》' },
      { key: 'B', text: '《西游记》' },
      { key: 'C', text: '《聊斋志异》' },
      { key: 'D', text: '《水浒传》' }
    ],
    answer: ['A', 'B', 'D'],
    analysis: '四大名著指《红楼梦》《西游记》《水浒传》《三国演义》。《聊斋志异》是清代蒲松龄的文言短篇小说集，文学地位很高但不在四大名著之列。',
    tag: '文学'
  },
  {
    id: 'm006',
    type: 'multiple',
    stem: '下列属于气象灾害的有：',
    options: [
      { key: 'A', text: '台风' },
      { key: 'B', text: '地震' },
      { key: 'C', text: '洪涝' },
      { key: 'D', text: '干旱' }
    ],
    answer: ['A', 'C', 'D'],
    analysis: '台风、洪涝、干旱都由大气运动异常引发，属于气象灾害。地震由地壳运动引起，属于地质灾害，与气象条件无直接因果关系。',
    tag: '常识'
  },

  {
    id: 'j001',
    type: 'judge',
    stem: '在标准大气压下，水的沸点是 100 摄氏度。',
    options: [
      { key: 'A', text: '正确' },
      { key: 'B', text: '错误' }
    ],
    answer: ['A'],
    analysis: '标准大气压（101.325 kPa）下纯水的沸点为 100 摄氏度。海拔升高、气压降低时沸点会下降，所以高原上水不到 100 度就沸腾，但题目限定标准大气压，说法正确。',
    tag: '常识'
  },
  {
    id: 'j002',
    type: 'judge',
    stem: '太阳从西边升起。',
    options: [
      { key: 'A', text: '正确' },
      { key: 'B', text: '错误' }
    ],
    answer: ['B'],
    analysis: '由于地球自西向东自转，在地面上观察到的太阳视运动是东升西落。太阳从西边升起在正常自然条件下不会发生，故说法错误。',
    tag: '常识'
  },
  {
    id: 'j003',
    type: 'judge',
    stem: '我国的首都是北京。',
    options: [
      { key: 'A', text: '正确' },
      { key: 'B', text: '错误' }
    ],
    answer: ['A'],
    analysis: '宪法明确规定中华人民共和国首都是北京。这是常识性事实，说法正确。',
    tag: '常识'
  },
  {
    id: 'j004',
    type: 'judge',
    stem: '声音可以在真空中传播。',
    options: [
      { key: 'A', text: '正确' },
      { key: 'B', text: '错误' }
    ],
    answer: ['B'],
    analysis: '声音是机械波，传播需要介质（固体、液体、气体）。真空中没有介质，声波无法传递，所以宇航员在太空中必须靠无线电通信。说法错误。',
    tag: '物理'
  },
  {
    id: 'j005',
    type: 'judge',
    stem: '一年有 12 个月。',
    options: [
      { key: 'A', text: '正确' },
      { key: 'B', text: '错误' }
    ],
    answer: ['A'],
    analysis: '现行公历（格里高利历）一年分为 12 个月，其中 1、3、5、7、8、10、12 月为 31 天，4、6、9、11 月为 30 天，2 月平年 28 天、闰年 29 天。说法正确。',
    tag: '常识'
  },
  {
    id: 'j006',
    type: 'judge',
    stem: '鲸鱼是鱼类。',
    options: [
      { key: 'A', text: '正确' },
      { key: 'B', text: '错误' }
    ],
    answer: ['B'],
    analysis: '鲸鱼用肺呼吸、胎生、哺乳，属于哺乳纲鲸目，不是鱼类。鱼类用鳃呼吸、卵生（多数），两者在分类上相距很远。说法错误。',
    tag: '生物'
  }
];
