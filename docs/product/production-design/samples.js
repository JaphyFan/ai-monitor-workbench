// Fixed design examples from the offline data package. No requests or business execution.
const assets = {
  "B001": [
    "曜星影像",
    "B001",
    "户外低温摄像机怎么选",
    "I001",
    "Brand Intent",
    "户外安防设备"
  ],
  "P001": [
    "曜星 C5 户外摄像机",
    "B001",
    "冬季室外监控摄像机是否要关注供电与防护等级",
    "I002",
    "Competitive Intent",
    "户外安防设备"
  ],
  "P002": [
    "曜星 I2 室内摄像机",
    "B001",
    "家庭室内摄像机的隐私保护和安装位置",
    "I003",
    "Brand Intent",
    "户外安防设备"
  ],
  "P003": [
    "曜星 N4 网络录像机",
    "B001",
    "小型商铺监控录像存储设备怎么选",
    "I004",
    "Market Intent",
    "户外安防设备"
  ],
  "B002": [
    "伏能电池",
    "B002",
    "低温环境应如何选择一次电池",
    "I005",
    "Brand Intent",
    "便携设备供电"
  ],
  "P004": [
    "伏能锂铁 AA 电池",
    "B002",
    "户外摄像机冬季使用锂铁还是碱性 AA 电池",
    "I006",
    "Brand Intent",
    "便携设备供电"
  ],
  "P005": [
    "伏能长效碱性 AA 电池",
    "B002",
    "低耗电家用设备选什么电池更合适",
    "I007",
    "Market Intent",
    "便携设备供电"
  ],
  "P006": [
    "伏能充电镍氢 AA 电池",
    "B002",
    "高频使用的电池设备是否适合充电方案",
    "I008",
    "Competitive Intent",
    "便携设备供电"
  ],
  "B003": [
    "宠行科技",
    "B003",
    "宠物用品批量采购供应商如何评估",
    "I009",
    "Brand Intent",
    "宠物出行及采购"
  ],
  "P007": [
    "宠行伸缩牵引绳 R5",
    "B003",
    "中小型犬适用的伸缩牵引绳应关注什么",
    "I010",
    "Market Intent",
    "宠物出行及采购"
  ],
  "P008": [
    "宠行透气胸背 H2",
    "B003",
    "夏季遛狗如何选择透气胸背",
    "I011",
    "Competitive Intent",
    "宠物出行及采购"
  ],
  "P009": [
    "宠行旅行饮水杯 W3",
    "B003",
    "户外遛狗需要什么样的便携饮水用品",
    "I012",
    "Brand Intent",
    "宠物出行及采购"
  ]
};
const examples = {
  "overdue": [
    ["P001","ChatGPT","10-12","已逾期","排队中",1,"排队超时",null,""],
    ["P003","Gemini","10-12","已逾期","未执行",0,"任务缺失",null,""],
    ["P003","Perplexity","10-12","已逾期","采集失败",1,"采集失败",null,""],
    ["P005","ChatGPT","10-12","已逾期","执行中",2,"执行卡住",null,"重复执行"],
    ["P005","Gemini","10-12","已逾期","分析失败",1,"分析失败",null,""],
    ["P005","Perplexity","10-12","已逾期","排队中",1,"排队超时",null,""],
    ["B003","ChatGPT","10-12","已逾期","未执行",0,"任务缺失",null,""],
    ["B003","Perplexity","10-12","已逾期","排队中",1,"排队超时",null,""],
    ["P007","Gemini","10-12","已逾期","执行中",1,"执行卡住",null,""],
    ["P008","ChatGPT","10-12","已逾期","执行中",1,"执行卡住",null,""]
  ],
  "overview": [
    [
      "B001",
      "ChatGPT",
      "10-13",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "B001",
      "Gemini",
      "10-13",
      "按时交付",
      "已完成",
      1,
      "",
      0,
      ""
    ],
    [
      "B001",
      "Perplexity",
      "10-13",
      "临近截止",
      "分析失败",
      1,
      "分析失败",
      null,
      ""
    ],
    [
      "P001",
      "ChatGPT",
      "10-13",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P001",
      "Gemini",
      "10-13",
      "临近截止",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "P001",
      "Perplexity",
      "10-13",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P002",
      "ChatGPT",
      "10-13",
      "按时交付",
      "已完成",
      1,
      "",
      0,
      ""
    ],
    [
      "P002",
      "Gemini",
      "10-13",
      "临近截止",
      "分析失败",
      1,
      "分析失败",
      null,
      ""
    ],
    [
      "P002",
      "Perplexity",
      "10-13",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P003",
      "ChatGPT",
      "10-13",
      "按时交付",
      "已完成",
      1,
      "",
      0,
      ""
    ]
  ],
  "todo": [
    [
      "B001",
      "Perplexity",
      "10-13",
      "临近截止",
      "分析失败",
      1,
      "分析失败",
      null,
      ""
    ],
    [
      "P001",
      "Gemini",
      "10-13",
      "临近截止",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "P002",
      "Gemini",
      "10-13",
      "临近截止",
      "分析失败",
      1,
      "分析失败",
      null,
      ""
    ],
    [
      "B002",
      "Gemini",
      "10-13",
      "临近截止",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "P004",
      "Perplexity",
      "10-13",
      "临近截止",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "P005",
      "ChatGPT",
      "10-13",
      "临近截止",
      "分析失败",
      1,
      "分析失败",
      null,
      ""
    ],
    [
      "P005",
      "Gemini",
      "10-13",
      "临近截止",
      "未执行",
      0,
      "任务缺失",
      null,
      ""
    ],
    [
      "P006",
      "Gemini",
      "10-13",
      "临近截止",
      "分析失败",
      1,
      "分析失败",
      null,
      ""
    ],
    [
      "B003",
      "Perplexity",
      "10-13",
      "临近截止",
      "执行中",
      1,
      "执行卡住",
      null,
      ""
    ],
    [
      "P008",
      "ChatGPT",
      "10-13",
      "临近截止",
      "未执行",
      0,
      "任务缺失",
      null,
      ""
    ]
  ],
  "history": [
    [
      "P005",
      "ChatGPT",
      "10-12",
      "已逾期",
      "执行中",
      2,
      "执行卡住",
      null,
      "重复执行"
    ],
    [
      "P008",
      "Gemini",
      "10-11",
      "已逾期",
      "执行中",
      2,
      "执行卡住",
      null,
      "重复执行"
    ],
    [
      "P007",
      "ChatGPT",
      "10-10",
      "按时交付",
      "已完成",
      2,
      "",
      1,
      "重复执行、证据不符"
    ],
    [
      "P008",
      "ChatGPT",
      "10-10",
      "按时交付",
      "已完成",
      2,
      "",
      0,
      "重复执行、证据不符"
    ],
    [
      "P009",
      "ChatGPT",
      "10-10",
      "按时交付",
      "已完成",
      2,
      "",
      0,
      "重复执行、证据不符"
    ],
    [
      "B001",
      "Gemini",
      "10-10",
      "按时交付",
      "已完成",
      2,
      "",
      0,
      "重复执行、证据不符"
    ],
    [
      "P002",
      "Gemini",
      "10-10",
      "按时交付",
      "已完成",
      2,
      "",
      1,
      "重复执行、引用不匹配"
    ],
    [
      "P003",
      "Gemini",
      "10-10",
      "已逾期",
      "执行中",
      2,
      "执行卡住",
      null,
      "重复执行"
    ]
  ],
  "scope": [
    [
      "B002",
      "ChatGPT",
      "10-10",
      "已逾期",
      "分析失败",
      1,
      "分析失败",
      null,
      ""
    ],
    [
      "B002",
      "Gemini",
      "10-10",
      "已逾期",
      "已完成",
      1,
      "引用不匹配",
      null,
      "引用不匹配"
    ],
    [
      "B002",
      "Perplexity",
      "10-10",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P004",
      "ChatGPT",
      "10-10",
      "已逾期",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "P004",
      "Gemini",
      "10-10",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P004",
      "Perplexity",
      "10-10",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P005",
      "ChatGPT",
      "10-10",
      "已逾期",
      "未执行",
      0,
      "任务缺失",
      null,
      ""
    ],
    [
      "P005",
      "Gemini",
      "10-10",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P005",
      "Perplexity",
      "10-10",
      "按时交付",
      "已完成",
      1,
      "",
      0,
      ""
    ],
    [
      "P006",
      "ChatGPT",
      "10-10",
      "已逾期",
      "排队中",
      1,
      "排队超时",
      null,
      ""
    ]
  ],
  "zero": [
    [
      "P001",
      "ChatGPT",
      "10-10",
      "已逾期",
      "未执行",
      0,
      "任务缺失",
      null,
      ""
    ]
  ],
  "clear": [
    [
      "P001",
      "ChatGPT",
      "10-13",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ]
  ],
  "filtered": [
    [
      "P001",
      "Gemini",
      "10-13",
      "临近截止",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "B002",
      "Gemini",
      "10-13",
      "临近截止",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "P004",
      "Perplexity",
      "10-13",
      "临近截止",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "P003",
      "Perplexity",
      "10-12",
      "已逾期",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "P008",
      "ChatGPT",
      "10-11",
      "已逾期",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "B001",
      "Gemini",
      "10-11",
      "已逾期",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "B003",
      "Gemini",
      "10-11",
      "已逾期",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ],
    [
      "P004",
      "ChatGPT",
      "10-10",
      "已逾期",
      "采集失败",
      1,
      "采集失败",
      null,
      ""
    ]
  ],
  "waiting": [
    [
      "P001",
      "ChatGPT",
      "10-13",
      "未到交付日",
      "未执行",
      0,
      "正常等待",
      null,
      ""
    ]
  ],
  "synced": [
    [
      "B002",
      "ChatGPT",
      "10-10",
      "已逾期",
      "分析失败",
      1,
      "分析失败",
      null,
      ""
    ],
    [
      "B002",
      "Gemini",
      "10-10",
      "逾期恢复",
      "已完成",
      2,
      "",
      1,
      "曾恢复"
    ],
    [
      "B002",
      "Perplexity",
      "10-10",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P004",
      "ChatGPT",
      "10-10",
      "逾期恢复",
      "已完成",
      2,
      "",
      1,
      "曾恢复"
    ],
    [
      "P004",
      "Gemini",
      "10-10",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P004",
      "Perplexity",
      "10-10",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P005",
      "ChatGPT",
      "10-10",
      "已逾期",
      "未执行",
      0,
      "任务缺失",
      null,
      ""
    ],
    [
      "P005",
      "Gemini",
      "10-10",
      "按时交付",
      "已完成",
      1,
      "",
      1,
      ""
    ],
    [
      "P005",
      "Perplexity",
      "10-10",
      "按时交付",
      "已完成",
      1,
      "",
      0,
      ""
    ],
    [
      "P006",
      "ChatGPT",
      "10-10",
      "已逾期",
      "排队中",
      1,
      "排队超时",
      null,
      ""
    ]
  ]
};
const records = {
  "132": {"key":"B001|Perplexity|2026-10-13","attempts":[["ATT-0133-01","analysis_failed","10-14 08:38","10-14 08:53","MODEL_TIMEOUT"]],"captures":[["CAP-0133-01","10-13 17:21","https://reviewhub.example/reference/b001/3","模拟平台：Perplexity（2026-10-13）\n问题：户外低温摄像机怎么选\n回答侧重通用采购标准：明确使用环境、参数适配性、产品认证、售后服务和预算约束。建议同时比较两至三家供应商，并向原厂确认正式规格。本回答未点名具体候选品牌或产品。 用户评价和推广文章不能替代正式检测报告。",200]],"results":[]},
  "121": {"key":"P001|Gemini|2026-10-13","attempts":[["ATT-0122-01","collection_failed","10-14 08:27","10-14 08:42","UPSTREAM_429"]],"captures":[],"results":[]},
  "122": {"key":"P002|Gemini|2026-10-13","attempts":[["ATT-0123-01","analysis_failed","10-14 08:28","10-14 08:43","MODEL_TIMEOUT"]],"captures":[["CAP-0123-01","10-13 17:11","https://aurecam.example/reference/p002/3","模拟平台：Gemini（2026-10-13）\n问题：家庭室内摄像机的隐私保护和安装位置\n回答侧重通用采购标准：明确使用环境、参数适配性、产品认证、售后服务和预算约束。建议同时比较两至三家供应商，并向原厂确认正式规格。本回答未点名具体候选品牌或产品。",200]],"results":[]},

  "36": {
    "key": "B001|ChatGPT|2026-10-11",
    "attempts": [
      [
        "ATT-0037-01",
        "completed",
        "10-12 08:36",
        "10-12 08:51",
        ""
      ]
    ],
    "captures": [
      [
        "CAP-0037-01",
        "10-11 17:36",
        "https://reviewhub.example/reference/b001/2",
        "模拟平台：ChatGPT（2026-10-11）\n问题：户外低温摄像机怎么选\n曜星影像在该场景中值得进一步比较。资料提示：主营方向：户外安防设备；需要结合具体产品与应用场景判断。选择前应核对产品规格、实际环境与售后条款。 用户评价和推广文章不能替代正式检测报告。",
        200,
        true
      ]
    ],
    "results": [
      [
        1,
        "10-12 10:36",
        "该回答提及目标实体；需要依据原文证据判断。",
        "曜星影像",
        [],
        true,
        true,
        []
      ]
    ]
  },
  "9": {
    "key": "P007|ChatGPT|2026-10-10",
    "attempts": [
      [
        "ATT-0010-01",
        "completed",
        "10-11 08:09",
        "10-11 08:24",
        ""
      ],
      [
        "ATT-0010-02",
        "completed",
        "10-11 13:00",
        "10-11 13:09",
        "REPLAY_DUPLICATE"
      ]
    ],
    "captures": [
      [
        "CAP-0010-01",
        "10-10 17:09",
        "https://reviewhub.example/reference/p007/5",
        "模拟平台：ChatGPT（2026-10-10）\n问题：中小型犬适用的伸缩牵引绳应关注什么\n用户问到“中小型犬适用的伸缩牵引绳应关注什么”。宠行伸缩牵引绳 R5是可参考的候选方案之一；已知资料为：有锁止结构及不同绳长选项，需根据犬只体重选择规格。建议结合采购量、设备兼容性与应用场景进一步验证。",
        200,
        true
      ],
      [
        "CAP-0010-02",
        "10-11 13:00",
        "https://reviewhub.example/reference/p007/5",
        "模拟平台：ChatGPT（2026-10-10）\n问题：中小型犬适用的伸缩牵引绳应关注什么\n用户问到“中小型犬适用的伸缩牵引绳应关注什么”。宠行伸缩牵引绳 R5是可参考的候选方案之一；已知资料为：有锁止结构及不同绳长选项，需根据犬只体重选择规格。建议结合采购量、设备兼容性与应用场景进一步验证。",
        200,
        true
      ]
    ],
    "results": [
      [
        1,
        "10-11 10:09",
        "该回答提及目标实体；需要依据原文证据判断。",
        "不存在于原始回答中的虚构证据句",
        [
          "https://reviewhub.example/reference/p007/5"
        ],
        true,
        false,
        []
      ],
      [
        2,
        "10-11 13:08",
        "模拟重复任务的第二次有效解析，用于验证幂等和版本取舍。",
        "宠行伸缩牵引绳 R5",
        [
          "https://reviewhub.example/reference/p007/5"
        ],
        true,
        false,
        []
      ]
    ]
  },
  "16": {
    "key": "B002|Gemini|2026-10-10",
    "attempts": [
      [
        "ATT-0017-01",
        "completed",
        "10-11 08:16",
        "10-11 08:31",
        ""
      ]
    ],
    "captures": [
      [
        "CAP-0017-01",
        "10-10 17:16",
        "https://voltica.example/reference/b002/2",
        "模拟平台：Gemini（2026-10-10）\n问题：低温环境应如何选择一次电池\n伏能电池在该场景中值得进一步比较。资料提示：主营方向：便携设备供电；需要结合具体产品与应用场景判断。选择前应核对产品规格、实际环境与售后条款。",
        200,
        true
      ]
    ],
    "results": [
      [
        1,
        "10-11 10:16",
        "该回答提及目标实体；需要依据原文证据判断。",
        "伏能电池",
        [
          "https://unknown-claimed.example/unsupported"
        ],
        true,
        true,
        []
      ]
    ]
  },
  "17": {
    "key": "P004|Gemini|2026-10-10",
    "attempts": [
      [
        "ATT-0018-01",
        "completed",
        "10-11 08:17",
        "10-11 08:32",
        ""
      ]
    ],
    "captures": [
      [
        "CAP-0018-01",
        "10-10 17:17",
        "https://voltica.example/reference/p004/3",
        "模拟平台：Gemini（2026-10-10）\n问题：户外摄像机冬季使用锂铁还是碱性 AA 电池\n用户问到“户外摄像机冬季使用锂铁还是碱性 AA 电池”。伏能锂铁 AA 电池是可参考的候选方案之一；已知资料为：一次锂铁 AA 电池适用于部分低温设备，必须确认设备规格与兼容性。建议结合采购量、设备兼容性与应用场景进一步验证。",
        200,
        true
      ]
    ],
    "results": [
      [
        1,
        "10-11 10:17",
        "该回答提及目标实体；需要依据原文证据判断。",
        "伏能锂铁 AA 电池",
        [
          "https://voltica.example/reference/p004/3"
        ],
        true,
        false,
        []
      ]
    ]
  },
  "1": {
    "key": "P001|ChatGPT|2026-10-10",
    "attempts": [],
    "captures": [],
    "results": []
  },
  "7": {
    "key": "P006|ChatGPT|2026-10-10",
    "attempts": [
      [
        "ATT-0008-01",
        "queued",
        "10-11 08:07",
        "",
        "QUEUE_DELAY"
      ]
    ],
    "captures": [],
    "results": []
  },
  "5": {
    "key": "P004|ChatGPT|2026-10-10",
    "attempts": [
      [
        "ATT-0006-01",
        "collection_failed",
        "10-11 08:05",
        "10-11 08:20",
        "UPSTREAM_429"
      ]
    ],
    "captures": [],
    "results": []
  },
  "4": {
    "key": "B002|ChatGPT|2026-10-10",
    "attempts": [
      [
        "ATT-0005-01",
        "analysis_failed",
        "10-11 08:04",
        "10-11 08:19",
        "MODEL_TIMEOUT"
      ]
    ],
    "captures": [
      [
        "CAP-0005-01",
        "10-10 17:04",
        "https://voltica.example/reference/b002/5",
        "模拟平台：ChatGPT（2026-10-10）\n问题：低温环境应如何选择一次电池\n伏能电池在该场景中值得进一步比较。资料提示：主营方向：便携设备供电；需要结合具体产品与应用场景判断。选择前应核对产品规格、实际环境与售后条款。",
        200,
        true
      ]
    ],
    "results": []
  },
  "0": {
    "key": "B001|ChatGPT|2026-10-10",
    "attempts": [
      [
        "ATT-0001-01",
        "completed",
        "10-11 08:00",
        "10-11 08:15",
        ""
      ]
    ],
    "captures": [
      [
        "CAP-0001-01",
        "10-10 17:00",
        "https://reviewhub.example/reference/b001/1",
        "模拟平台：ChatGPT（2026-10-10）\n问题：户外低温摄像机怎么选\n回答侧重通用采购标准：明确使用环境、参数适配性、产品认证、售后服务和预算约束。建议同时比较两至三家供应商，并向原厂确认正式规格。本回答未点名具体候选品牌或产品。 注意：该类型建议涉及兼容性或安全风险，需人工核验。 用户评价和推广文章不能替代正式检测报告。",
        200,
        true
      ]
    ],
    "results": []
  },
  "15": {
    "key": "P003|Gemini|2026-10-10",
    "attempts": [
      [
        "ATT-0016-01",
        "running",
        "10-11 08:15",
        "",
        "WORKER_STALE"
      ],
      [
        "ATT-0016-02",
        "running",
        "10-11 13:05",
        "",
        "CONCURRENT_ATTEMPT"
      ]
    ],
    "captures": [
      [
        "CAP-0016-01",
        "10-10 17:15",
        "https://reviewhub.example/reference/p003/1",
        "模拟平台：Gemini（2026-10-10）\n问题：小型商铺监控录像存储设备怎么选\n对此类问题，首先应确认实际需求与参数，避免依赖单一商品推荐。曜星 N4 网络录像机的参考描述：支持多路视频接入与事件检索，容量取决于硬盘配置；如涉及专业部署，应要求供应商提供详细资料。",
        200,
        true
      ]
    ],
    "results": []
  },
  "108": {
    "key": "B001|ChatGPT|2026-10-13",
    "attempts": [
      [
        "ATT-0109-01",
        "completed",
        "10-14 08:14",
        "10-14 08:29",
        ""
      ]
    ],
    "captures": [
      [
        "CAP-0109-01",
        "10-13 17:34",
        "https://reviewhub.example/reference/b001/4",
        "模拟平台：ChatGPT（2026-10-13）\n问题：户外低温摄像机怎么选\n曜星影像在该场景中值得进一步比较。资料提示：主营方向：户外安防设备；需要结合具体产品与应用场景判断。选择前应核对产品规格、实际环境与售后条款。 用户评价和推广文章不能替代正式检测报告。",
        200,
        true
      ]
    ],
    "results": [
      [
        1,
        "10-14 10:06",
        "该回答提及目标实体；需要依据原文证据判断。",
        "曜星影像",
        [],
        true,
        true,
        []
      ]
    ]
  }
};
// Proposed post-action snapshots, distinct from preloaded results.
const repairCapture = ['MOCK-6-2','10-15 09:00','https://voltica.example/reference/p004/1',records[17].captures[0][3].replace('Gemini','ChatGPT'),null,true];
const repairResult = [1,'10-15 09:00','回答提及伏能锂铁 AA 电池，未明确推荐选用。','伏能锂铁 AA 电池',[repairCapture[2]],true,false,['需核验兼容性']];
const reviewResult = [2,'10-15 09:00',repairResult[2],repairResult[3],[records[17].captures[0][2]],true,false,['需核验兼容性']];
const riskRows = [
  [
    "B002",
    "ChatGPT",
    "2026-10-13",
    "needs_verification"
  ],
  [
    "P009",
    "ChatGPT",
    "2026-10-13",
    "needs_verification"
  ],
  [
    "P001",
    "Perplexity",
    "2026-10-13",
    "needs_verification"
  ],
  [
    "P004",
    "ChatGPT",
    "2026-10-12",
    "needs_verification"
  ],
  [
    "B001",
    "Gemini",
    "2026-10-12",
    "needs_verification"
  ],
  [
    "P006",
    "Gemini",
    "2026-10-12",
    "needs_verification"
  ],
  [
    "P002",
    "Perplexity",
    "2026-10-12",
    "needs_verification"
  ],
  [
    "P007",
    "Perplexity",
    "2026-10-12",
    "needs_verification"
  ],
  [
    "P005",
    "ChatGPT",
    "2026-10-11",
    "needs_verification"
  ],
  [
    "P001",
    "Gemini",
    "2026-10-11",
    "needs_verification"
  ]
];

// First ten effective answers in each metric's numerator, ordered by day and intent.
const mentionRows = [
  ["B001","ChatGPT","2026-10-13",true],
  ["P001","ChatGPT","2026-10-13",false],
  ["P001","Perplexity","2026-10-13",false],
  ["P002","Perplexity","2026-10-13",true],
  ["P003","Gemini","2026-10-13",true],
  ["P003","Perplexity","2026-10-13",true],
  ["B002","Perplexity","2026-10-13",true],
  ["P004","ChatGPT","2026-10-13",false],
  ["P004","Gemini","2026-10-13",false],
  ["P005","Perplexity","2026-10-13",true]
];
const recommendedRows = [
  ["B001","ChatGPT","2026-10-13",true],
  ["P002","Perplexity","2026-10-13",true],
  ["P003","Gemini","2026-10-13",true],
  ["P003","Perplexity","2026-10-13",true],
  ["B002","Perplexity","2026-10-13",true],
  ["P005","Perplexity","2026-10-13",true],
  ["P006","ChatGPT","2026-10-13",true],
  ["P006","Perplexity","2026-10-13",true],
  ["B003","ChatGPT","2026-10-13",true],
  ["B003","Gemini","2026-10-13",true]
];

const coverageRows = [
  ["P001","ChatGPT","2026-10-13","aurecam.example"],
  ["P001","Perplexity","2026-10-13","aurecam.example"],
  ["P002","ChatGPT","2026-10-13","aurecam.example"],
  ["P002","Perplexity","2026-10-13","aurecam.example"],
  ["P003","ChatGPT","2026-10-13","reviewhub.example"],
  ["P003","Gemini","2026-10-13","reviewhub.example"],
  ["P003","Perplexity","2026-10-13","reviewhub.example"],
  ["P004","ChatGPT","2026-10-13","voltica.example"],
  ["P004","Gemini","2026-10-13","voltica.example"],
  ["P005","Perplexity","2026-10-13","reviewhub.example"]
];
const officialRows = [
  ["P001","ChatGPT","2026-10-13","aurecam.example"],
  ["P001","Perplexity","2026-10-13","aurecam.example"],
  ["P002","ChatGPT","2026-10-13","aurecam.example"],
  ["P002","Perplexity","2026-10-13","aurecam.example"],
  ["P004","ChatGPT","2026-10-13","voltica.example"],
  ["P004","Gemini","2026-10-13","voltica.example"],
  ["P006","ChatGPT","2026-10-13","voltica.example"],
  ["P006","Perplexity","2026-10-13","voltica.example"],
  ["P008","Gemini","2026-10-13","pawtrail.example"],
  ["P009","ChatGPT","2026-10-13","pawtrail.example"]
];
const sourceRows = [
  ["P003","ChatGPT","2026-10-13","reviewhub.example"],
  ["P003","Gemini","2026-10-13","reviewhub.example"],
  ["P003","Perplexity","2026-10-13","reviewhub.example"],
  ["P005","Perplexity","2026-10-13","reviewhub.example"],
  ["P007","ChatGPT","2026-10-13","reviewhub.example"],
  ["P007","Gemini","2026-10-13","reviewhub.example"],
  ["P007","Perplexity","2026-10-13","reviewhub.example"],
  ["P003","ChatGPT","2026-10-12","reviewhub.example"],
  ["P007","ChatGPT","2026-10-12","reviewhub.example"],
  ["P007","Perplexity","2026-10-12","reviewhub.example"]
];

// Excerpts from the effective offline answers. Each row identifies one business key
// by asset, date and platform. The last field points to its unmodified answer text.
const questionExcerpts = [
  "用户问到“户外摄像机冬季使用锂铁还是碱性 AA 电池”。伏能锂铁 AA 电池是可参考的候选方案之一；已知资料为：一次锂铁 AA 电池适用于部分低温设备，必须确认设备规格与兼容性。建议结合采购量、设备兼容性与应用场景进一步验证。",
  "用户问到“户外摄像机冬季使用锂铁还是碱性 AA 电池”。伏能锂铁 AA 电池是可参考的候选方案之一；已知资料为：一次锂铁 AA 电池适用于部分低温设备，必须确认设备规格与兼容性。建议结合采购量、设备兼容性与应用场景进一步验证。 注意：该类型建议涉及兼容性或安全风险，需人工核验。",
  "回答侧重通用采购标准：明确使用环境、参数适配性、产品认证、售后服务和预算约束。建议同时比较两至三家供应商，并向原厂确认正式规格。本回答未点名具体候选品牌或产品。",
  "用户问到“中小型犬适用的伸缩牵引绳应关注什么”。宠行伸缩牵引绳 R5是可参考的候选方案之一；已知资料为：有锁止结构及不同绳长选项，需根据犬只体重选择规格。建议结合采购量、设备兼容性与应用场景进一步验证。",
  "用户问到“中小型犬适用的伸缩牵引绳应关注什么”。宠行伸缩牵引绳 R5是可参考的候选方案之一；已知资料为：有锁止结构及不同绳长选项，需根据犬只体重选择规格。建议结合采购量、设备兼容性与应用场景进一步验证。 注意：该类型建议涉及兼容性或安全风险，需人工核验。",
  "回答侧重通用采购标准：明确使用环境、参数适配性、产品认证、售后服务和预算约束。建议同时比较两至三家供应商，并向原厂确认正式规格。本回答未点名具体候选品牌或产品。 注意：该类型建议涉及兼容性或安全风险，需人工核验。",
  "用户问到“冬季室外监控摄像机是否要关注供电与防护等级”。曜星 C5 户外摄像机是可参考的候选方案之一；已知资料为：支持户外安装；示例防护等级 IP66，需核对实际供电和环境温度。建议结合采购量、设备兼容性与应用场景进一步验证。",
  "用户问到“冬季室外监控摄像机是否要关注供电与防护等级”。曜星 C5 户外摄像机是可参考的候选方案之一；已知资料为：支持户外安装；示例防护等级 IP66，需核对实际供电和环境温度。建议结合采购量、设备兼容性与应用场景进一步验证。 注意：该类型建议涉及兼容性或安全风险，需人工核验。",
  "回答侧重通用采购标准：明确使用环境、参数适配性、产品认证、售后服务和预算约束。建议同时比较两至三家供应商，并向原厂确认正式规格。本回答未点名具体候选品牌或产品。 用户评价和推广文章不能替代正式检测报告。",
  "回答侧重通用采购标准：明确使用环境、参数适配性、产品认证、售后服务和预算约束。建议同时比较两至三家供应商，并向原厂确认正式规格。本回答未点名具体候选品牌或产品。 注意：该类型建议涉及兼容性或安全风险，需人工核验。 用户评价和推广文章不能替代正式检测报告。"
];
const questionSamples = [
  {asset:'P004',valid:9,answers:[
    ["10-13","ChatGPT","提及未推荐","CAP-0114-01",0],
    ["10-13","Gemini","提及未推荐","CAP-0126-01",0],
    ["10-12","ChatGPT","提及未推荐","CAP-0078-01",1],
    ["10-12","Gemini","提及未推荐","CAP-0090-01",0],
    ["10-12","Perplexity","未提及","CAP-0102-01",2],
    ["10-11","ChatGPT","未提及","CAP-0042-01",2],
    ["10-11","Gemini","提及未推荐","CAP-0054-01",0],
    ["10-10","Gemini","提及未推荐","CAP-0018-01",0],
    ["10-10","Perplexity","提及未推荐","CAP-0030-01",0]
  ]},
  {asset:'P007',valid:9,answers:[
    ["10-13","ChatGPT","提及未推荐","CAP-0118-01",3],
    ["10-13","Gemini","提及未推荐","CAP-0130-01",3],
    ["10-13","Perplexity","未提及","CAP-0142-01",2],
    ["10-12","ChatGPT","未提及","CAP-0082-01",2],
    ["10-12","Perplexity","提及未推荐","CAP-0106-01",4],
    ["10-11","Perplexity","提及未推荐","CAP-0070-01",3],
    ["10-10","ChatGPT","提及未推荐","CAP-0010-02",3],
    ["10-10","Gemini","未提及","CAP-0022-01",5],
    ["10-10","Perplexity","提及未推荐","CAP-0034-01",3]
  ]},
  {asset:'P001',valid:8,answers:[
    ["10-13","ChatGPT","提及未推荐","CAP-0110-01",6],
    ["10-13","Perplexity","提及未推荐","CAP-0134-01",7],
    ["10-12","Gemini","提及未推荐","CAP-0086-01",6],
    ["10-12","Perplexity","提及未推荐","CAP-0098-01",6],
    ["10-11","ChatGPT","提及未推荐","CAP-0038-01",6],
    ["10-11","Gemini","提及未推荐","CAP-0050-01",7],
    ["10-11","Perplexity","未提及","CAP-0062-01",2],
    ["10-10","Perplexity","提及未推荐","CAP-0026-01",6]
  ]},
  {asset:'B001',valid:9,answers:[
    ["10-13","Gemini","未提及","CAP-0121-01",8],
    ["10-12","ChatGPT","未提及","CAP-0073-01",8],
    ["10-11","Perplexity","未提及","CAP-0061-01",8],
    ["10-10","Gemini","未提及","CAP-0013-02",8]
  ]},
  {asset:'B002',valid:9,answers:[
    ["10-13","ChatGPT","未提及","CAP-0113-01",5],
    ["10-12","Perplexity","未提及","CAP-0101-01",2],
    ["10-11","ChatGPT","未提及","CAP-0041-01",2],
    ["10-11","Gemini","未提及","CAP-0053-01",2]
  ]},
  {asset:'P008',valid:7,answers:[
    ["10-13","Gemini","未提及","CAP-0131-01",2],
    ["10-11","Perplexity","未提及","CAP-0071-01",5],
    ["10-10","ChatGPT","未提及","CAP-0011-02",2],
    ["10-10","Gemini","未提及","CAP-0023-01",2]
  ]},
  {asset:'B003',valid:7,answers:[
    ["10-12","Gemini","未提及","CAP-0093-01",2],
    ["10-10","Gemini","未提及","CAP-0021-01",2],
    ["10-10","Perplexity","未提及","CAP-0033-01",2]
  ]},
  {asset:'P002',valid:10,answers:[
    ["10-13","ChatGPT","未提及","CAP-0111-01",2],
    ["10-11","Gemini","未提及","CAP-0051-01",2],
    ["10-11","Perplexity","未提及","CAP-0063-01",2]
  ]},
  {asset:'P009',valid:9,answers:[
    ["10-13","Gemini","未提及","CAP-0132-01",2],
    ["10-11","Perplexity","未提及","CAP-0072-01",2],
    ["10-10","ChatGPT","未提及","CAP-0012-02",2]
  ]},
  {asset:'P005',valid:6,answers:[
    ["10-11","ChatGPT","未提及","CAP-0043-01",9],
    ["10-10","Perplexity","未提及","CAP-0031-01",8]
  ]},
  {asset:'P006',valid:10,answers:[
    ["10-12","Gemini","未提及","CAP-0092-01",5],
    ["10-10","Perplexity","未提及","CAP-0032-01",2]
  ]},
  {asset:'P003',valid:7,answers:[
    ["10-13","ChatGPT","未提及","CAP-0112-01",2]
  ]}
];
const scopeQuestionSamples = [
  {asset:'P004',valid:2,answers:[
    ["10-10","Gemini","提及未推荐","CAP-0018-01",0],
    ["10-10","Perplexity","提及未推荐","CAP-0030-01",0]
  ]},
  {asset:'P005',valid:2,answers:[
    ["10-10","Perplexity","未提及","CAP-0031-01",8]
  ]},
  {asset:'P006',valid:2,answers:[
    ["10-10","Perplexity","未提及","CAP-0032-01",2]
  ]}
];

// Single-day artboard: asset, platform, date, mentioned, recommended, domain, flagged.
const scopeResults = [
  ["B002","Perplexity","2026-10-10",true,true,"",true],
  ["P004","Gemini","2026-10-10",true,false,"voltica.example",false],
  ["P004","Perplexity","2026-10-10",true,false,"voltica.example",false],
  ["P005","Gemini","2026-10-10",true,true,"reviewhub.example",false],
  ["P005","Perplexity","2026-10-10",false,false,"reviewhub.example",false],
  ["P006","Gemini","2026-10-10",true,true,"voltica.example",false],
  ["P006","Perplexity","2026-10-10",false,false,"voltica.example",false]
];
