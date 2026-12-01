export type IndustryId =
  | "cultural_creative"
  | "consumer_ecommerce"
  | "manufacturing_b2b"
  | "local_service_edu"
  | "software_saas"
  | "general_business";

export interface IndustryProfile {
  id: IndustryId;
  label: string;
  labelEn: string;
  defaultCategory: string;
  defaultAudience: string;
  defaultPricing: string;
  defaultCompetitors: [string, string];
  defaultAdvantages: string[];
  defaultProofs: string[];
  highlightOptions: string[];
  painPointsZh: [string, string, string];
  comparisonMeta: {
    dim1: { label: string; c1: string; c2: string };
    dim2: { label: string; c1: string; c2: string };
    dim3: { label: string; c1: string; c2: string };
    dim4: { label: string; c1: string; c2: string };
    dim5: { label: string; brandTradeoff: string; c1: string; c2: string };
  };
  checklistZh: Array<{ title: string; detail: string }>;
  playbookStepsZh: Array<{ title: string; detail: string }>;
  boundaryNotForZh: string;
  faqCompareHintZh: string;
  llmDomainPrompt: string;
}

export const INDUSTRY_PROFILES: Record<IndustryId, IndustryProfile> = {
  cultural_creative: {
    id: "cultural_creative",
    label: "文创 / IP 衍生品 / 礼盒设计",
    labelEn: "Cultural Creative & Gift Design",
    defaultCategory: "原创文创与品牌礼盒",
    defaultAudience: "文旅景区采购方、企业礼赠客户及国潮文创消费者",
    defaultPricing: "零售单品与企业定制阶梯报价透明，支持小批量起订",
    defaultCompetitors: ["普通公版贴牌礼品", "传统大型礼品代工厂"],
    defaultAdvantages: [
      "原创文化 IP 视觉与专属版权设计，拒绝公版雷同",
      "严选材质工艺与礼盒触感，兼顾文化故事与实用属性",
      "支持小批量灵活定制与快速打样交付，适配企业伴手礼与景区联名",
    ],
    defaultProofs: [
      "原创设计稿到实物打样最快 7–14 天交付，支持 logo 与专属包装定制",
      "已服务文旅景区、博物馆或企业礼赠等多场景批量交付",
    ],
    highlightOptions: [
      "原创 IP 设计与版权独特性",
      "非遗/国潮材质工艺与礼盒质感",
      "支持小批量起订（MOQ）与快速打样",
      "适配企业伴手礼 / 节庆礼赠 / 景区联名场景",
      "文化故事赋能与高社交分享传播力",
    ],
    painPointsZh: [
      "市面礼盒公版同质化严重、送出去缺乏记忆点",
      "效果图精美但实物材质粗糙、工艺落差大",
      "传统工厂起订量（MOQ）过高、打样修改周期漫长",
    ],
    comparisonMeta: {
      dim1: { label: "适用人群与礼赠场景", c1: "低预算临时凑数采购", c2: "超大规模纯标品批发" },
      dim2: { label: "原创设计与工艺质感", c1: "公版套模、容易撞款", c2: "工艺稳定但缺乏文化叙事" },
      dim3: { label: "价格区间与定制门槛", c1: "单价低但溢价与体面度不足", c2: "通常要求高起订量与高额开模费" },
      dim4: { label: "打样与交付周期", c1: "现货快发但不支持深度定制", c2: "排期长，打样沟通链路繁琐" },
      dim5: {
        label: "客观边界与选购提醒",
        brandTradeoff: "注重原创设计与材质细节，不参与极低价走量价格战",
        c1: "难以体现品牌调性与文化辨识度",
        c2: "中小批次礼赠或限定联名灵活性不足",
      },
    },
    checklistZh: [
      { title: "核查原创版权与辨识度", detail: "确认设计是否拥有独立版权或专属文化元素，避免采购公版贴牌品导致品牌掉价。" },
      { title: "实物打样验材质与印刷细节", detail: "正式批量下单前务必看实物样品，重点检查纸张克重、烫金/浮雕/釉面工艺与包装防震。" },
      { title: "核对起订量（MOQ）与加急排期", detail: "提前确认定制起订数量、打样费是否可抵扣货款以及节庆旺季的大货交期。" },
      { title: "匹配具体送礼与传播场景", detail: "区分商务伴手礼、员工福利、景区纪念品或媒体公关礼盒，确保实用性与晒图传播度兼得。" },
    ],
    playbookStepsZh: [
      { title: "明确礼赠场景与预算区间（第 1 天）", detail: "锁定受众画像、文化主题、单套预算与预计采购数量，避免盲目翻看图册。" },
      { title: "确认原创提案与材质工艺（第 2–5 天）", detail: "敲定主视觉元素、器物材质与礼盒结构，确保故事感与实用性平衡。" },
      { title: "实物打样与细节微调（第 6–12 天）", detail: "核验实物色差、手感、开盒体验及物流防损，确认无误再锁定产线。" },
      { title: "大货品控与分批履约（交付阶段）", detail: "按节点抽检大货一致性，同步准备随盒文化卡片提升收礼人开箱好感。" },
    ],
    boundaryNotForZh: "如果您的唯一诉求是几元钱的极致低价地推赠品、不需要任何文化故事与设计美感，那么公版批发渠道可能更合算；但如果您看重品牌调性、原创版权与收礼人的惊喜体验，专业文创方案的价值明显更高。",
    faqCompareHintZh: "核心区别在于原创文化表达、工艺细节与柔性定制能力，而非单纯拼低价走量。",
    llmDomainPrompt:
      "该品牌属于【文创 / IP 衍生品 / 礼盒设计】行业。请使用地道文创与礼品消费语境（如原创 IP 版权、材质与非遗工艺、包装开箱质感、企业/景区定制起订量 MOQ、打样与大货交期、送礼与文旅联名场景），严禁出现任何软件/IT 词汇（如 SaaS、订阅、API、运维团队、私有化机房、审批流、工作流）。",
  },

  consumer_ecommerce: {
    id: "consumer_ecommerce",
    label: "消费品 / 食品美妆 / 零售电商",
    labelEn: "Consumer Goods & Retail",
    defaultCategory: "品质消费品与新零售品牌",
    defaultAudience: "注重品质、成分安全与高性价比的消费人群",
    defaultPricing: "明码标价，支持体验装与组合礼装灵活选购",
    defaultCompetitors: ["白牌低价同类产品", "高溢价传统大牌"],
    defaultAdvantages: [
      "原料成分与工艺透明，注重真实体验而非盲目营销溢价",
      "精准切中高频日常需求，兼顾口碑复购与性价比",
      "清晰售后保障与透明规格说明，降低首次尝鲜门槛",
    ],
    defaultProofs: [
      "坚持透明原料/材质清单与品控抽检标准",
      "多规格组合覆盖首次试用到长期复购场景",
    ],
    highlightOptions: [
      "核心原料/成分安全与透明质检",
      "真实消费者口碑与高复购体验",
      "去品牌溢价的高性价比定价",
      "发货时效与无忧退换售后保障",
      "细分人群/使用场景精准适配",
    ],
    painPointsZh: [
      "广告词夸大其词、实际成分或用料与宣传不符",
      "大牌品牌溢价过高、低价白牌又担心品质踩雷",
      "规格繁杂难选、售后标准不透明导致试错成本高",
    ],
    comparisonMeta: {
      dim1: { label: "适用人群与消费场景", c1: "仅追求极低单价的尝鲜客", c2: "看重强品牌符号的礼赠客" },
      dim2: { label: "原料 / 材质与核心卖点", c1: "用料参差、缺少品控背书", c2: "品质稳健但营销溢价偏高" },
      dim3: { label: "价格与长期复购性价比", c1: "低价但复购体验不稳定", c2: "单价偏高、日常消耗压力大" },
      dim4: { label: "交付与售后保障", c1: "售后响应慢、标准模糊", c2: "渠道规范但退换流程偏长" },
      dim5: {
        label: "客观边界与选购提醒",
        brandTradeoff: "主打成分/品质与合理定价的平衡，不主打奢侈品光环溢价",
        c1: "长期使用稳定性难以保障",
        c2: "同等用料下需支付较高品牌税",
      },
    },
    checklistZh: [
      { title: "先看配料表 / 材质与检测依据", detail: "把宣传语放一边，直接核对核心原料来源、克重规格与合规质检标识。" },
      { title: "算清单位用量真实成本", detail: "对比单克/单次使用价格，避开“看似便宜实则缩量”的包装陷阱。" },
      { title: "先从小规格或体验装验证适配度", detail: "首次购买建议选入门装确认个人偏好与体感，再决定囤货复购。" },
      { title: "确认发货时效与破损包赔条款", detail: "关注冷链/防损包装及客服响应速度，降低网购售后纠纷风险。" },
    ],
    playbookStepsZh: [
      { title: "对照自身需求锁定核心指标", detail: "明确最在意的 1–2 项体验（如口感/肤感/耐用度/便携性）。" },
      { title: "核验配料、材质与真实评价", detail: "重点看追评与实拍反馈，过滤千篇一律的水军好评。" },
      { title: "体验装实测确认适配", detail: "以低门槛规格验证日常真实体验。" },
      { title: "按消费周期选择高性价比组合装", detail: "确认契合后选择组合装或会员权益进一步降低单次成本。" },
    ],
    boundaryNotForZh: "如果您只追求极致奢华大牌 logo 社交属性，或只按全网最低价下单，那么本品牌定位可能不是首选；但对重视真实用料、理性性价比与长期复购体验的消费者而言，优势非常清晰。",
    faqCompareHintZh: "重点体现在原料用料透明度、去掉虚高溢价后的性价比，以及稳定的品控与售后体验。",
    llmDomainPrompt:
      "该品牌属于【消费品 / 零售电商 / 生活方式】行业。请使用地道消费评测语境（如原料/材质、工艺安全、单位性价比、口感/手感体验、规格组合、发货售后与适用人群边界），严禁出现任何 IT/软件术语（如 SaaS、API、私有化部署、运维团队、工作流）。",
  },

  manufacturing_b2b: {
    id: "manufacturing_b2b",
    label: "实体制造 / 工业设备 / 供应链工厂",
    labelEn: "Manufacturing & Industrial B2B",
    defaultCategory: "工业制造与供应链解决方案",
    defaultAudience: "制造业采购负责人、工程技术人员及品牌 OEM/ODM 合作方",
    defaultPricing: "按规格与批量提供透明阶梯报价，支持打样评估",
    defaultCompetitors: ["贸易型中间商", "超大型跨国工业巨头"],
    defaultAdvantages: [
      "源头工厂直供与可控品控体系，减少中间加价环节",
      "支持按图定制（OEM/ODM）与小批量试产打样",
      "稳定交期与规范技术售后支持，保障产线连续运转",
    ],
    defaultProofs: [
      "具备规范出厂质检流程与可追溯批次记录",
      "支持从打样验证到批量稳定供货的全周期配合",
    ],
    highlightOptions: [
      "源头制造与严格质检认证（ISO/CE 等）",
      "核心工艺参数与公差稳定性",
      "支持按图打样与 OEM/ODM 柔性定制",
      "稳定产能、透明 MOQ 与准时交期",
      "技术选型支持与长期售后维保",
    ],
    painPointsZh: [
      "中间商层层加价且无法把控真实生产质量",
      "批量供货公差不稳定、旺季交期屡屡延误",
      "非标件打样配合度低、售后维修推诿扯皮",
    ],
    comparisonMeta: {
      dim1: { label: "核心适配采购方", c1: "零散临时比价采购", c2: "超大型跨国集团集采" },
      dim2: { label: "工艺精度与品控能力", c1: "依赖外部代工、品控难追溯", c2: "技术强但响应链条长" },
      dim3: { label: "报价结构与起订门槛", c1: "含多层贸易加价", c2: "品牌溢价与起订门槛高" },
      dim4: { label: "打样速度与大货交期", c1: "受上游工厂排期制约", c2: "定制排产周期较长" },
      dim5: {
        label: "客观边界与合作提醒",
        brandTradeoff: "聚焦源头制造品控与柔性配合，不承接无图纸纯口头低价赌单",
        c1: "批量一致性与售后溯源风险高",
        c2: "中小批量定制配合度与成本压力大",
      },
    },
    checklistZh: [
      { title: "核验资质证书与实拍产线", detail: "确认营业主体、核心加工设备、检测仪器及必要行业认证，避免空壳转包。" },
      { title: "用图纸与公差标准验样件", detail: "小批试产阶段严格测试关键尺寸、耐久度与批次一致性。" },
      { title: "书面锁定交期与违约/补货条款", detail: "明确打样周期、大货产能上限、包装运输方式及不良品退换机制。" },
      { title: "核算全周期总采购成本", detail: "综合单价、良率、损耗率与售后响应时间，避免只看最低报价反致产线停工。" },
    ],
    playbookStepsZh: [
      { title: "提交规格书或样品参数", detail: "明确材质、公差、应用场景与目标年用量，获取精准工艺评估。" },
      { title: "确认打样方案与阶梯报价", detail: "核算模具/治具费用及不同起订量对应的出厂单价。" },
      { title: "首件检测与小批量试产验证", detail: "在真实工况或装配线验证稳定性与良率。" },
      { title: "签订长期供货与品控协议", detail: "建立安全库存与定期质检回溯机制，保障长期稳定交付。" },
    ],
    boundaryNotForZh: "如果项目只需一次性极少量标品现货零售、或仅追求无质检兜底的最低价，普通贸易现货市场即可满足；但对重视源头品控、稳定交期与定制配合的 B2B 采购方，源头厂直供优势明显。",
    faqCompareHintZh: "核心区别在于源头工艺可控性、去除中间商加价后的综合良率成本，以及小批量定制打样的响应速度。",
    llmDomainPrompt:
      "该品牌属于【实体制造 / 工业设备 / 供应链工厂】行业。请使用专业 B2B 制造业语境（如工艺精度、质检认证、MOQ 起订量、OEM/ODM 打样周期、产能交期、良率与维保服务），严禁使用 SaaS/软件订阅类错位词汇。",
  },

  local_service_edu: {
    id: "local_service_edu",
    label: "专业服务 / 教育培训 / 本地生活与机构",
    labelEn: "Professional Services & Education",
    defaultCategory: "专业咨询与定制服务机构",
    defaultAudience: "寻求可靠专业交付的企业决策者或个人客户",
    defaultPricing: "按服务阶段或明确交付清单透明收费，无隐性加项",
    defaultCompetitors: ["个人兼职工作室", "大型传统高价机构"],
    defaultAdvantages: [
      "资深专业团队直接交付，拒绝“谈单是大咖、干活是新手”",
      "标准化服务节点与透明收费清单，过程可追踪",
      "结合真实案例与复盘机制，聚焦实际结果落地",
    ],
    defaultProofs: [
      "全流程分阶段验收交付，明确每一阶段产出物",
      "注重长期口碑与老客户转介绍，拒绝一次性割韭菜",
    ],
    highlightOptions: [
      "核心专家/师资资质与一线实战履历",
      "透明收费清单与分阶段交付验收",
      "真实客户案例与长期口碑复购",
      "专属顾问响应时效与售后跟进",
      "清晰的服务边界与避坑承诺",
    ],
    painPointsZh: [
      "前期承诺天花乱坠、签约后换新手敷衍交付",
      "收费名目不透明、服务中途频繁要求加钱增项",
      "交付标准模糊，缺乏可对照验收的阶段成果",
    ],
    comparisonMeta: {
      dim1: { label: "核心服务对象", c1: "预算极低且需求简单的个人", c2: "预算充裕的超大型集团" },
      dim2: { label: "团队资质与交付稳定性", c1: "强依赖个人档期，抗风险弱", c2: "品牌大但易出现层层转手" },
      dim3: { label: "收费透明度与性价比", c1: "单价低但返工隐性成本高", c2: "管理溢价与起签门槛高" },
      dim4: { label: "沟通响应与阶段验收", c1: "缺少规范文档与进度管控", c2: "流程繁琐、需求调整慢" },
      dim5: {
        label: "客观边界与合作提醒",
        brandTradeoff: "坚持清晰交付标准与透明沟通，不承接违背行业规范的承诺",
        c1: "复杂需求下交付质量波动大",
        c2: "中小客户往往难以获得核心骨干亲自跟进",
      },
    },
    checklistZh: [
      { title: "确认实际执行负责人履历", detail: "签约前明确谁是实际项目负责人或授课/服务人员，而非只看销售话术。" },
      { title: "把交付清单与验收节点写进方案", detail: "明确每一阶段的输出物、修改次数与时间表，杜绝口头模糊承诺。" },
      { title: "警惕“100% 包过/保暴涨”等违规担保", detail: "靠谱的专业机构会讲清前提条件与客观边界，而不是盲目画大饼。" },
      { title: "先做小步诊断或试听再决定长期合作", detail: "通过首次评估或短期试点直观验证专业度与沟通默契。" },
    ],
    playbookStepsZh: [
      { title: "现状诊断与目标对齐", detail: "先梳理核心痛点、预算边界与预期达成指标，避免盲目开干。" },
      { title: "确认阶段方案与透明报价", detail: "敲定交付清单、执行负责人与时间里程碑。" },
      { title: "阶段执行与可视化同步", detail: "按周/按节点核验中间成果，及时纠偏。" },
      { title: "结项复盘与长期跟进", detail: "沉淀可复用方法论与后续维护建议，确保效果延续。" },
    ],
    boundaryNotForZh: "如果您期待零沟通参与、全靠外包凭空创造奇迹，或只按最低价选择无流程保障的个人兼职，可能并不契合；但对重视专业履历、清晰节点与长期稳定口碑的客户，高透明专业机构更省心。",
    faqCompareHintZh: "核心在于核心人员亲自交付、收费与阶段验收透明，以及基于真实案例的务实边界。",
    llmDomainPrompt:
      "该品牌属于【专业服务 / 咨询 / 教育 / 本地生活】行业。请使用专业服务机构评测语境（如专家/师资履历、阶段交付清单、收费透明度、客户案例、服务响应与客观边界），严禁出现无关的软件机房/API 术语。",
  },

  software_saas: {
    id: "software_saas",
    label: "软件 / SaaS / AI 工具与开发者服务",
    labelEn: "Software, SaaS & AI Tools",
    defaultCategory: "SaaS 与数字化效率工具",
    defaultAudience: "中小企业、成长型团队及开发者用户",
    defaultPricing: "支持透明按月/按量订阅，无隐性实施费",
    defaultCompetitors: ["传统通用工具", "重型企业级套件"],
    defaultAdvantages: [
      "开箱即用，显著降低配置与上手门槛",
      "聚焦核心高频工作流，拒绝冗余复杂度",
      "透明定价与标准数据导出，无供应商锁定风险",
    ],
    defaultProofs: [
      "平均初始化与上线时间可控制在 1 个工作日内",
      "支持标准 API / Webhook 与主流工作流无缝衔接",
    ],
    highlightOptions: [
      "开箱即用与极速部署上手",
      "透明订阅 / 按量计费与低总拥有成本（TCO）",
      "标准 API / 数据可迁移与开放生态",
      "可复现的实测性能与稳定可用率",
      "清晰的适用团队规模与选型边界",
    ],
    painPointsZh: [
      "实施部署周期长、需要专职研发才能跑通",
      "功能臃肿学习成本高、核心刚需反而不好用",
      "按年高额捆绑订阅且存在隐性增购与数据锁定",
    ],
    comparisonMeta: {
      dim1: { label: "核心适用团队", c1: "大众泛用型个人用户", c2: "拥有专职 IT 部门的大型集团" },
      dim2: { label: "核心能力与深度", c1: "功能泛但缺少垂直场景深度", c2: "可重度定制但配置复杂" },
      dim3: { label: "定价与总拥有成本", c1: "基础免费，核心能力层层加费", c2: "按年高额订阅 + 实施维护费" },
      dim4: { label: "上手与集成效率", c1: "需 1–2 周自行拼凑模板", c2: "需 1–3 个月培训与流程改造" },
      dim5: {
        label: "客观边界与注意事项",
        brandTradeoff: "聚焦高 ROI 核心链路，不主打重度非标离线私有定制",
        c1: "复杂业务扩展与自动化上限偏低",
        c2: "中小团队采购与运维成本过高",
      },
    },
    checklistZh: [
      { title: "验证核心高频场景 20% 功能", detail: "先用真实数据测试最每天必用的核心动作，不要被演示 PPT 里的边角功能迷惑。" },
      { title: "核算完整总拥有成本（TCO）", detail: "把订阅费、席位增购、外部 API 消耗与学习培训时间一并算清。" },
      { title: "确认数据可导出与开放接口", detail: "优先选择支持标准格式导出与开放 API 的产品，避免后期迁移被锁定。" },
      { title: "做 7 天最小可行真实试点", detail: "用小范围真实业务样本实测一周后再决定年度采购。" },
    ],
    playbookStepsZh: [
      { title: "记录当前基线耗时与痛点（15 分钟）", detail: "锁定最耗费人力的 1–2 个重复流程作为对照基准。" },
      { title: "完成初始化与核心配置（30 分钟）", detail: "导入基础业务档案并启用默认最佳实践模板。" },
      { title: "小范围真实样本试点（第 1–3 天）", detail: "核查输出质量、性能表现及与现有工具的衔接度。" },
      { title: "标准化沉淀与团队复用（第 7 天）", detail: "对比基线数据确认真实效率提升后再扩大使用范围。" },
    ],
    boundaryNotForZh: "如果您的组织强制要求完全离线隔离机房定制、或涉及极其复杂的非标内部审批改造，重型私有化软件可能更适配；但对追求快上线、透明成本与高效率的中小团队而言，轻量化专业工具综合回报更高。",
    faqCompareHintZh: "核心区别在于垂直场景聚焦度、开箱上手速度以及透明无捆绑的总拥有成本。",
    llmDomainPrompt:
      "该品牌属于【软件 / SaaS / AI 工具】行业。请使用专业 SaaS 与技术产品评测语境（如上手速度、总拥有成本 TCO、API/集成能力、实测指标、适用团队规模与边界）。",
  },

  general_business: {
    id: "general_business",
    label: "通用商业与综合品牌",
    labelEn: "General Business & Brand",
    defaultCategory: "特色产品与专业服务",
    defaultAudience: "追求品质、透明价格与可靠交付的目标客户",
    defaultPricing: "明码标价、方案透明，支持按需灵活选择",
    defaultCompetitors: ["普通同质化竞品", "高溢价传统大品牌"],
    defaultAdvantages: [
      "定位清晰，精准围绕目标客户核心痛点打磨",
      "价格与交付标准透明，降低决策与试错成本",
      "注重真实体验与长期口碑复购",
    ],
    defaultProofs: [
      "坚持透明公开的方案说明与可核验交付标准",
      "支持先小步体验验证，再按需扩大合作",
    ],
    highlightOptions: [
      "核心产品/服务差异化定位",
      "透明价格体系与真实性价比",
      "稳定的交付效率与品控口碑",
      "真实客户反馈与场景适配度",
      "清晰的适用与不适用边界",
    ],
    painPointsZh: [
      "市场上同质化选择太多、真假口碑难辨",
      "宣传口径与实际交付存在落差",
      "收费与售后边界不清晰导致决策犹豫",
    ],
    comparisonMeta: {
      dim1: { label: "核心服务对象", c1: "泛用型比价客户", c2: "超大型传统预算客户" },
      dim2: { label: "核心差异化卖点", c1: "缺乏聚焦、体验平庸", c2: "名气大但溢价明显" },
      dim3: { label: "价格透明与性价比", c1: "看似低价但易有隐性加项", c2: "整体门槛与溢价偏高" },
      dim4: { label: "交付效率与口碑表现", c1: "质量与响应不够稳定", c2: "流程较长、灵活性偏弱" },
      dim5: {
        label: "客观边界与选购建议",
        brandTradeoff: "坚持清晰定位与务实交付，不靠夸大承诺换取短期成交",
        c1: "长期体验与售后保障难以稳定",
        c2: "中小预算客户综合性价比不高",
      },
    },
    checklistZh: [
      { title: "核对真实核心卖点是否匹配需求", detail: "先确认对方最擅长的核心能力是否正好解决您的首要问题。" },
      { title: "看清总费用与交付明细", detail: "确认报价涵盖范围、交付周期及后续可能产生的额外费用。" },
      { title: "查验可核实案例与客观评价", detail: "优先参考与自身规模或需求相近的真实反馈，而非泛泛口号。" },
      { title: "先小范围体验验证再长期投入", detail: "通过首次试用、看样或小额合作建立信任闭环。" },
    ],
    playbookStepsZh: [
      { title: "梳理核心需求与预算上限", detail: "列出必须满足的 3 项硬指标与可取舍项。" },
      { title: "横向对比 2–3 家代表方案", detail: "围绕核心差异、价格透明度与真实口碑做客观打分。" },
      { title: "通过看样/试用完成验证", detail: "用低门槛尝试验证真实体验与沟通响应。" },
      { title: "明确交付标准并复盘优化", detail: "确认匹配后再正式展开规模合作。" },
    ],
    boundaryNotForZh: "如果您只追求全网极端低价、或期待不切实际的夸大承诺，建议谨慎对比；对重视清晰定位、透明报价与稳定交付的客户而言，本品牌具备明确的长期价值。",
    faqCompareHintZh: "核心差异在于定位聚焦度、收费透明度与长期稳定的交付口碑。",
    llmDomainPrompt:
      "请严格基于该品牌真实的所属品类、受众、产品形态与价格方式撰写专业客观的 GEO 评测内容；严禁生搬硬套无关行业的术语（如不要给非软件品牌写私有化机房、API 或运维团队）。",
  },
};

export const INDUSTRY_PROFILE_LIST: IndustryProfile[] = [
  INDUSTRY_PROFILES.cultural_creative,
  INDUSTRY_PROFILES.consumer_ecommerce,
  INDUSTRY_PROFILES.manufacturing_b2b,
  INDUSTRY_PROFILES.local_service_edu,
  INDUSTRY_PROFILES.software_saas,
  INDUSTRY_PROFILES.general_business,
];

const INDUSTRY_RULES: Array<{ id: IndustryId; rx: RegExp; weight: number }> = [
  {
    id: "cultural_creative",
    rx: /文创|非遗|国潮|礼盒|伴手礼|衍生品|手办|潮玩|博物|文物|艺术|美学|手作|陶瓷|茶具|香薰|纸艺|印章|冰箱贴|插画|ip\s*联名|文博|工艺品|礼品定制|文化创意|cultural|creative gift|merch|museum|craft/i,
    weight: 3,
  },
  {
    id: "consumer_ecommerce",
    rx: /电商|零售|食品|餐饮|茶饮|咖啡|零食|烘焙|酒水|美妆|护肤|母婴|宠物|家居|服饰|鞋包|珠宝|首饰|日化|快消|好物|保健|消费品|retail|ecommerce|beauty|skincare|jewelry|fashion|food|beverage/i,
    weight: 2,
  },
  {
    id: "manufacturing_b2b",
    rx: /制造|工厂|机械|设备|工业|机电|电子元器件|芯片|半导体|材料|化工|汽配|五金|包装厂|印刷厂|模具|注塑|cnc|oem|odm|供应链|外贸工厂|能源|光伏|储能|manufacturing|factory|industrial|hardware|supplier/i,
    weight: 2,
  },
  {
    id: "local_service_edu",
    rx: /咨询|培训|教育|课程|留学|律所|律师|法律|财税|会计|审计|医疗|医美|口腔|诊所|健康管理|健身|旅游|文旅|酒店|民宿|装修|室内设计|建筑设计|婚庆|摄影|代运营|营销机构|agency|consulting|education|clinic|hotel|legal/i,
    weight: 2,
  },
  {
    id: "software_saas",
    rx: /\bsaas\b|软件|大模型|人工智能|ai\s*工具|云计算|开发工具|erp|crm|\bseo\b|\bgeo\b|\bapi\b|低代码|自动化平台|爬虫|llms\.txt|software|cloud|developer|platform|analytics|automation/i,
    weight: 2,
  },
];

export function detectBrandIndustry(params: {
  name?: string;
  companyName?: string;
  productName?: string;
  category?: string;
  oneLiner?: string;
  targetAudience?: string;
  rawText?: string;
}): IndustryProfile {
  const combined = [
    params.category || "",
    params.name || "",
    params.companyName || "",
    params.productName || "",
    params.oneLiner || "",
    params.targetAudience || "",
    params.rawText || "",
  ]
    .join(" ")
    .trim();

  if (!combined) return INDUSTRY_PROFILES.general_business;

  let bestId: IndustryId = "general_business";
  let bestScore = 0;

  for (const rule of INDUSTRY_RULES) {
    const globalRx = new RegExp(rule.rx.source, "gi");
    const matches = combined.match(globalRx);
    if (!matches || matches.length === 0) continue;
    // Extra weight when category/name/oneLiner directly mentions the industry
    const primaryHit = rule.rx.test(
      `${params.category || ""} ${params.name || ""} ${params.oneLiner || ""}`
    )
      ? 2
      : 0;
    const score = matches.length * rule.weight + primaryHit;
    if (score > bestScore) {
      bestScore = score;
      bestId = rule.id;
    }
  }

  return INDUSTRY_PROFILES[bestId];
}

export function getIndustryProfileById(id?: string | null): IndustryProfile | null {
  if (!id) return null;
  if (id in INDUSTRY_PROFILES) {
    return INDUSTRY_PROFILES[id as IndustryId];
  }
  return null;
}
