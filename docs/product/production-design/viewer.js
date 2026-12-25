// ID | title | requirement coverage | condition | layout and handling | return or recovery
const catalog = [
['工作台',[
['overview','监测总览','F11–F14','加载完成，当前范围含全部监测对象、平台和业务日。','先核对交付与截止时间，再看提及率、推荐标记率和提及后推荐标记率。对照趋势与平台，查看最值得关注的三个提问。','点击更多指标在当前页展开。选择异常进入任务监测，关闭回答明细返回总览。'],
['tasks','任务监测','F11–F13 · F15–F17 · F27','选择顶部任务监测或点击总览中的应有任务。','在这里核对六阶段、当前问题和完整任务列表。巡检覆盖当时可见的全部任务和报表，不受筛选和分页影响。','关闭详情保留页码与局部筛选。切回监测总览沿用同一对象、平台和日期。']
]],
['监测总览 · 展开与状态',[
['moreMetrics','总览 · 更多指标','F14 · 回答表现','在监测总览展开更多指标。','增加分析引用覆盖率、官网来源覆盖率和需核验回答占比。点击分析引用覆盖率查看来源。趋势与提问并排，下方按平台比较六项指标。','收起后恢复三项常用指标，范围不变。'],
['homeChecked','总览 · 巡检完成','F12 · F27–F30','在任务监测完成巡检后返回总览。','显示上次巡检时间及 5 组报表差异。报表差异不计入 44 项待恢复。','点击差异进入历史快照核对。调整范围后按新范围展示同一次巡检的结果。'],
['checkedMetrics','巡检后展开指标','F14 · F27–F30','巡检完成后展开更多指标。','保留巡检时间及差异，显示六项表现与完整平台对比。','收起仅改变指标展示，不清除巡检摘要。'],
['homeScope','总览 · 品牌单日','F11–F14','伏能电池及旗下产品，10 月 10 日。','7 / 12 项有效。单日直接查看平台和提问，省去趋势线。没有有效回答的平台显示长横线。','切换任务监测或展开指标保留品牌、平台和日期。'],
['scopeMetrics','品牌单日 · 更多指标','F11–F14','在品牌单日展开更多指标。','以 7 条有效回答统计表现，以 5 条提及回答计算提及后推荐标记率。','收起回到单日总览。'],
['homeZero','总览 · 无有效回答','F11–F14 · F30','P001、ChatGPT、10 月 10 日。','应有 1 项，完成率 0%。整个表现区只说明一次无有效回答，不展示零值趋势。','查看待恢复任务，定位缺失的业务键。'],
['homeLoading','总览 · 加载中','F11–F14','已导入，正在读取当前范围。','保留筛选，隐藏旧范围指标和操作，不预填零值。','只采用最后一次查询的结果。'],
['homeError','总览 · 加载失败','F11–F14','无法取得当前范围的统计。','保留原条件，不把查询失败解释为未导入。','重试只查询当前范围。'],
['analysisLoad','回答表现加载中','F14','任务统计已返回，正在汇总有效回答。','保留任务统计与交付提醒，清除过期图表。','只显示当前范围的表现。'],
['analysisError','回答表现加载失败','F14','交付统计可用，回答表现未能加载。','只在表现区提示失败，任务监测仍可进入。','重试统计查询，不触发解析。']
]],
['监测总览 · 指标明细',[
['metricGuide','指标口径','F14','点击回答表现右侧的指标口径。','按当前范围说明六项指标的计算规则和分子、分母。','关闭回到原来的展开状态。'],
['mentionDetail','提及率明细','F14 · F18','点击提及率 68%。','100 条有效回答中有 68 条提及目标，区分是否标记为推荐。','查看原文后返回对应明细，关闭回到监测总览。'],
['recommendDetail','推荐标记率明细','F14 · F18','点击推荐标记率 48%。','100 条有效回答中有 48 条被生效分析标记为推荐，标记不一定代表原文明示推荐。','关闭后保留范围及指标展开状态。'],
['coverageDetail','分析引用覆盖率明细','F14 · F18','展开更多指标后点击分析引用覆盖率 76%。','76 条有效回答的生效分析含合规引用。引用可来自采集地址，原文未必包含该链接。','关闭回到原指标。'],
['officialDetail','官网来源覆盖率明细','F14 · F18','点击官网来源覆盖率 53%。','100 条有效回答中有 53 条的分析引用与各自目标的官网主机名精确匹配，无需提及目标。','关闭回到原指标。'],
['conditionalDetail','提及后推荐标记率明细','F14 · F18','点击总览的提及后推荐标记率 70.59%。','分母为 68 条提及回答，分子为同时提及目标且标记为推荐的 48 条回答。','关闭回到展开状态。'],
['riskDetail','需核验回答占比明细','F14 · F18','展开后点击需核验回答占比。','100 条有效回答中有 15 条标记为需人工核验。按整条回答统计，可能涉及通用场景或其他对象。','关闭回到展开状态。'],
['sourceDetail','引用来源明细','F14 · F18','从分析引用覆盖率明细选择 reviewhub.example。','76 条含分析引用的有效回答中，23 条引用了该域名。同一域名每条回答只计一次。','返回分析引用覆盖率明细，或关闭回到已展开的总览。']
]],
['任务监测 · 交付时效',[
['near','临近截止','F12 · F16–F17','点击总览的 11 项临近截止。','待恢复标签保留 44 项，增加交付状态筛选后命中 11 项。顶部仍统计 144 项。','点击前三条提问可预览任务详情。清除状态可查看全部待恢复。'],
['overdue','已逾期','F12 · F16–F17','点击总览的 33 项已逾期。','只列已过截止且尚未交付的任务。巡检仍覆盖全部 144 项。','关闭详情后按原路径返回。'],
['nearDetail','临近截止 · 分析失败','F18–F20 · F32','从临近截止列表打开曜星影像的 Perplexity 任务。','10 月 15 日 12:00 截止。复用原文重新解析。','关闭回到临近截止列表。成功后同步更新总览和任务统计。'],
['nearCollect','临近截止 · 采集失败','F18–F20 · F31','从临近截止列表打开曜星 C5 的 Gemini 任务。','上游限流，未取得原文，提供补采。','关闭回到临近截止列表，不取消已受理的操作。'],
['nearTimeout','临近截止 · 解析超时','F18–F20 · F32','从临近截止列表打开曜星 I2 的 Gemini 任务。','原文可用，保留本次失败并复用对应采集记录。','返回原列表，原行移除时聚焦相邻任务。']
]],
['范围与数据导入',[
['picker','选择监测对象','F11','点击筛选区的监测对象按钮，在按钮下方展开列表。','动态搜索品牌、产品和编号。展开与选择分离，品牌范围包括旗下产品。','选择后回到第 1 页。Esc 关闭并保留原范围。'],
['import','数据导入 · 核对','F04–F10','在监测总览或任务监测的顶栏打开居中弹窗。','展示完整离线包的配置与计划数量，当前筛选不限制导入。','取消或关闭保留原页面和筛选。确认后在弹窗内展示核对进度。'],
['importBusy','数据导入 · 核对中','F07–F10','已受理整包核对。','显示已确认的阶段并防止重复提交。进度未知时先查原操作。','关闭不取消操作。可从关联画板查看成功与失败示例。'],
['importDone','数据导入 · 完成','F07–F10','核对通过并关联历史。','展示本批次实际关联的数量。保留已有采集、版本与恢复记录。','完成后关闭弹窗，刷新原页面并复核原筛选。'],
['importFailed','数据导入 · 核对失败','F06–F07','已确认计划核对未通过。','标明具体对象、平台和日期。已有数据继续保留。','修正来源后重新核对，或关闭回到原页面。'],
['pickSearch','搜索对象','F11','搜索名称、品牌或编号。','按品牌展示命中的产品，保留完整名称和唯一编号。','输入只过滤候选，选择后更新工作台。'],
['pickLoad','对象读取中','F11','初次获取候选。','状态反馈位于选择器内，保留当前范围。','完成后聚焦搜索，失败就地重试。'],
['pickMore','加载更多品牌','F11','对象量大，滚动至结果末尾。','仅展示本次返回的项目，追加下一批时保留位置。','无总数时不显示虚构计数，追加失败只重试该批。'],
['pickNone','找不到对象','F11','查询没有匹配结果。','区分空查询和空配置。','清空搜索恢复完整候选。'],
['pickError','对象读取失败','F11','无法获取候选。','保留工作台与搜索条件。','重试或关闭，禁止自动切到全部。'],
['objectEmpty','没有可用对象','F01–F03 · F11','已成功读取空配置。','不显示无意义的零值报表。','导入数据或查看配置。'],
['objectLost','原选择失效','F11','对象已移除或不再可用。','停止依赖原范围的操作。不能默认为全部对象。','明确重选后重新请求数据。'],
]],
['任务监测',[
['scope','任务监测 · 品牌与业务日','F11–F13 · F15','伏能电池及旗下三个产品，10 月 10 日。','四个对象共 12 项任务，7 项有效，完成率 58.33%。5 项待恢复按主因归类。','选择平台名可继续收窄。取消平台只保留品牌和业务日。'],
['zero','任务监测 · 单品无有效结果','F11–F13 · F15 · F30','P001、ChatGPT、10 月 10 日。','应有 1 项，0 次尝试。完成率为 0%，待恢复原因是任务缺失。','保留这条任务，可以打开详情补采。单品无独立快照，全量巡检仍核对品牌快照。'],
['scopeTodo','品牌单日 · 待恢复','F11–F13 · F16–F17','从伏能电池单日总览进入待恢复。','仅 5 项待恢复，本例均已逾期。顶部保留 12 项应有任务，统计分母不变。','点击全部回到该品牌单日的任务列表。'],
['filterMenu','问题及交付状态','F17','展开任务问题筛选。','区分当前问题、历史告警和交付状态。','保持分母，选中条件后回到第一页。'],
['filtered','筛选采集失败','F17','选择采集失败。','保留全局范围和标签计数，只展示命中任务。','清除条件返回当前标签。'],
['waiting','正常等待','F28 · F35','模拟时点早于采集和分析。','保留应有任务，正常等待不加入待恢复。','有后续记录时，回看只读。'],
['synced','恢复后的范围统计','F34','伏能电池在 10 月 10 日的两项异常已恢复。','有效数由 7 增至 9，逾期恢复保留标注。','清除范围后，全量应为 102 项有效、42 项待恢复。'],
['todo','待恢复任务','F12 · F16–F17','点击待恢复数量或切换标签。','交付时效与最近执行分列。正常等待和恢复中的任务不计入待恢复。','恢复成功后同步监测总览，保留历史记录。失败且仍无有效结果时回到待恢复。'],
['history','历史异常','F16 · F21 · F29','从历史异常或巡检告警进入。','仅列当前已有有效结果的异常任务，按业务键去重。已被替代的版本、重复执行或恢复记录均可定位。','点问题任务先打开告警版本。关闭后保留页码和筛选。'],
['empty','搜索无匹配','F15–F17','局部搜索无结果。','搜索作用于当前分类和问题条件，不改总览、标签数量与巡检分母。','清空搜索保留其余条件。条件也无匹配时提供清除问题筛选。'],
['clear','范围内全部交付','F15–F17 · F30','P001、ChatGPT、10 月 13 日。','待恢复为 0，有效完成 1 项。成功空态与查询失败分别呈现。','查看全部回到此范围的任务。'],
['listLoad','任务列表加载中','F15','翻页或局部条件变化。','保留标题、筛选和有效统计，行内容用等高占位。仅列表标记忙碌。','只接受最后一次查询的结果，焦点留在发起控件。'],
['listError','任务查询失败','F15','交付统计可用，列表请求失败。','失败信息在表内，避免误报没有任务。','重新加载只重试当前查询，保留标签、页码和筛选。'],
['offline','工作台断线','F26 · F34','已展示数据后连接断开。','保留最后同步时间，暂停写操作，允许查看缓存和刷新状态。','先查原操作，再核对当前列表与统计。未确认之前不得自动重发。']
]],
['巡检',[
['scanning','巡检进行中','F27','巡检当时可见的全部任务和报表。','巡检进度为静态示例。运行期间避免重复提交。','筛选只影响展示范围，不改变全量巡检记录。'],
['inspected','巡检结果','F27–F29','首次巡检完成，覆盖 144 个业务键。','恢复中单列。重复执行按任务计，证据和引用异常按结果版本计，告警不累加到待恢复数。','列表和分类按任务去重。历史异常只统计当前已有有效结果的任务。'],
['diff','历史快照差异','F30','36 组快照中有 5 组存在差异。','按品牌、平台、业务日和快照生成时间分组，用报表导入时已有的计划与快照生成时生效的预置结果核对应有数、有效完成数和目标提及率。','每组差异只计一次，不计入待恢复。后续恢复和修正保留原差异。'],
['scanError','巡检失败','F27','巡检超时，旧结果未更新。','显示最近成功时间。区分失败与巡检通过，不能显示零异常。','确认原操作失败后重试全量巡检。']
]],
['任务详情',[
['evidence','生效版本与证据','F18–F21','P007 · ChatGPT，当前 V2。','同屏对照采集原文与分析结论。高亮证据，按版本切换采集编号、时间和引用。','关闭后回到列表原提问。复制业务键成功时播报。'],
['invalid','历史证据不符','F20–F21 · F29','从历史异常进入 V1。','原文不能定位证据，保留 V1 文本且不高亮。顶部仍标出 V2 生效。','切回 V2 核对有效结果。重新解析须使用当前选中的采集记录。'],
['noCitation','有效结果无引用','F20 · F25','B001 · ChatGPT，10 月 11 日。','引用数组为空，显示无引用。','空引用允许通过校验，不计入分析引用覆盖率的分子。'],
['repairFail','补采失败','F31 · F34','已知本次补采失败。','保留原始错误与本次记录，不能增加完成数。','已确认操作结束时允许再补采。'],
['citation','引用与来源不匹配','F20 · F25 · F32','B002 · Gemini，V1 未通过校验。','有效证据可定位，错误引用单独标红。无生效版本，不计入有效数。','复用原文重新解析。空数组允许通过校验，显示无引用。'],
['missing','零尝试 · 补采','F18–F19 · F31','应有任务存在，无采集记录。','保留业务键和截止时间。采集编号、HTTP 和首次有效时间均为空。','补采新增尝试和回答，随后自动解析，不覆盖其他尝试。'],
['collection','采集失败','F19 · F31','上游限流，未取得有效回答。','失败码归于尝试，禁止猜测 HTTP 字段。','有补采样本时允许补采，保留失败记录。'],
['stalled','排队超时','F28 · F33','服务已判定排队超时。','展示原排队时刻与超时原因。未确认超时的排队仅显示等待。','重新调度新增一次尝试。原执行的迟到结果不得覆盖新尝试。'],
['running','执行卡住','F28–F29 · F33','服务判定执行已失效，另有并发记录。','保留已采集的原文和重复尝试。主要原因决定唯一操作。','确认旧执行失效才可重试。并发记录单独计入历史。'],
['parse','分析失败','F22 · F32','原文有效，模型超时。','展示已采集的原文和时间，结果区域说明尚无结论。','重新解析复用采集记录，不触发补采。'],
['absent','已完成但无结果','F13 · F28 · F32','B001 · ChatGPT，执行已完成。','已过巡检点仍无分析结果。执行完成不等于有效交付。','复用原始回答重新解析，校验通过后才增加有效完成数。'],
['detailLoad','详情加载中','F18–F21','打开抽屉，正在获取详情。','先清空上一条记录，标题和关闭入口可用。','关闭后取消读取或忽略迟到响应。'],
['detailError','详情加载失败','F18–F21','详情读取失败。','抽屉内显示重试，禁止展示上一任务的数据或操作。','重试同一业务键，关闭恢复列表位置。']
]],
['解析与恢复',[
['queued','解析排队','F22 · F26','已提交重新解析。','显示当前采集编号。模型选择和提交按钮锁定，原生效结果仍可核对。','关闭抽屉不取消操作，再次打开从服务恢复进度。'],
['progress','解析中','F22–F26','使用所选记录解析。','排队已完成。原文仅按文本展示，模型输出不能直接生效。','收到结果转入校验。超时后保留失败原因。'],
['validate','结果校验中','F24–F26','已收到结构化草稿。','由业务服务核对结构、归属、原文、证据和每条引用。','校验通过生成新生效版本，失败保留原有效版本。'],
['verifyFailed','复核失败','F26 · F32','P004 · Gemini，复核超时。','V1 继续生效，保留失败记录。完成数和首次有效时间均不变。','确认失败后可重试同一回答。'],
['verifyDone','复核成功','F21 · F26 · F34','失败后重试，V2 通过。','V1 留存，V2 生效。执行历史区分失败与成功，完成数不再增加。','详情、任务、总览和巡检使用同一版本数据。'],
['noLive','Live 不可用','F23','当前选择 Live，模型服务不可用。','说明阻塞原因，禁用提交。不展示密钥，不自动降级。','可显式选择 Mock，或在服务恢复后重新确认。'],
['repair','离线补采中','F31 · F34','补采请求已受理。','先采集再解析和校验。保留既有失败，仍归待恢复。','完成后重新读取本任务和全局统计。'],
['recovered','逾期恢复成功','F19 · F31 · F34','P004 · ChatGPT，从无有效结果恢复。','离线补采的 HTTP 为不适用。显示首次有效时间，保留失败尝试。','新增一次有效完成，进入曾恢复历史，历史快照保持原值。'],
['unknown','操作状态待确认','F26 · F34','提交后连接中断，原请求结果未知。','操作区域只允许查状态，不展示虚构的失败或成功。','确认在途则继续跟踪，确认失败才开放重试。'],
['readOnly','回看历史时点','F35','查看已有后续处理的历史任务。','只展示当前模拟时间已发生的记录。禁用修改并解释原因。','回到最新时点后，重新核实是否可操作。']
]],
['数据与设置',[
['start','首次加载','F04–F07','已确认业务库为空且允许加载测试数据。','展示品牌、平台、日期和预计任务。监测配置加载前可查。','从独立计划生成开始，禁止从队列数量推断加载状态。'],
['read','读取配置','F01–F07','开始接入离线包。','读取启用对象、唯一有效提问、平台及日期。锁定加载入口。','缺失或重复提问定位至对象和意图。'],
['plan','生成并核对计划','F04–F06','读取配置完成。','按业务键独立生成计划，双向核对应有清单。','差异阻止加载，全部通过才关联历史。'],
['attach','关联历史','F08–F10','计划比对完成。','按业务键关联尝试、采集记录、结果、快照和补采样本，保留零尝试。','确认持久化成功后进入监测总览。重复加载不得覆盖恢复记录。'],
['planError','计划核对失败','F06–F07','故障样例，提问与清单不符。','错误提示包含对象、平台、日期和差异字段。','修正离线来源，重新核对后加载。'],
['importError','历史关联失败','F08–F10','故障样例，执行记录无法关联。','保留出错阶段和尝试编号，不将数据异常默认为空库。','确认已有写入后重试，不重复导入。'],
['sources','监测配置 · 数据源','F01','打开只读配置。','按平台列出编号、回放方式、地址、参考限额和启用状态。','不受工作台筛选影响。关闭返回原焦点。'],
['objects','监测配置 · 对象与提问','F02–F03','切换到对象与提问。','展示 3 个品牌和 9 个产品，每项标出归属、意图、场景和问题。','弹窗内容独立滚动，标题、页签与关闭入口保持可见。'],
['settings','演示设置','F35–F36','只在可用的演示环境出现入口。','时点和进度跨标签页共用。筛选与巡检视图独立。','处理期间禁改时间，完成后关闭并刷新可见记录。'],
]],
['系统页面',[
['service','业务服务已连接','现有 Web · status','状态请求成功，示例数量为 7。','显示 Mock 模式及排队和执行中的合计。此数字独立于交付任务。','刷新重新读取服务，不触发导入或解析。'],
['serviceZero','队列为零','现有 Web · status','请求成功且 pending 为 0。','明确显示 0，保留 Mock 模式和刷新入口。','不能据此判断业务库为空或全部交付完成。'],
['serviceLoad','服务连接中','现有 Web · loading','正在请求服务状态。','不预填数值，状态文本便于读屏。','成功后显示返回值，连接失败进入服务不可用。'],
['unavailable','服务不可用','现有 Web · status','服务不可达或返回无效。','隐藏数量，保留本机服务与数据库排查提示。','刷新仅查询状态，不重启服务。'],
['pageError','页面加载失败','现有 Web · error','页面级错误边界。','与业务服务离线分离，不暴露堆栈、凭据或内部地址。','重新加载对应页面，保留可恢复的视图条件。'],
['notFound','未找到页面','现有 Web · not-found','访问不存在的页面。','提供明确返回入口。','返回监测总览。演示预览退出后恢复原上下文。']
]],
['组件规范',[
['controls','操作与输入','组件 · 控件','控件变体对照。','主操作每个区域一个，危险操作仅用于确认。聚焦环与选中使用不同形态。','桌面按钮高度为 36 像素。输入错误提供可执行的纠正建议。'],
['feedback','状态与反馈','组件 · 反馈','任务、分析和操作状态对照。','颜色、图形和文字并用。临近截止与逾期恢复语义不同，以文字为准。','失败提示保留至解决，复制成功等轻量反馈自动消退。']
]],
['监测总览 · 值得关注的提问',[
['questions','全部关注提问','F14 · F18','在值得关注的提问右侧点击查看全部。','按监测对象和提问统计。按未提及与提及未标记推荐的合计次数降序排列，只收录命中的提问，首页展示前三条。并列时依次按提及未标记推荐次数降序、监测对象编号升序。','点击任一提问查看命中的回答，关闭回到原范围。'],
['questionDetail','提问下的回答明细','F14 · F18','点击总览或全部提问中的一行。','保留该提问的有效回答数，按业务日列出未提及和提及未标记推荐的回答。未标记推荐不代表负面评价，请结合提问意图判断。','返回全部提问或关闭回到原总览，保留范围及展开状态。']
]]
];
const pages = catalog.flatMap(([group,items])=>items.map(([id,title,ref,when,how,exit])=>({id,title,ref,when,how,exit,group})));
const el = id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
let current,fit=true;
const label = n=>String(n+1).padStart(2,'0');
const controls=el('pages');
el('prev').innerHTML=icon('ChevronLeft');
el('next').innerHTML=icon('ChevronRight');
for(const [group,items] of catalog){
  const opt=document.createElement('optgroup');
  opt.label=group;
  for(const [id,name] of items)opt.append(new Option(`${label(pages.findIndex(p=>p.id===id))}　${name}`,id));
  controls.append(opt);
}
if(params.has('art'))document.body.classList.add('art');
function sizeBoard(){
  const board=el('board'),sheet=el('sheet'),width=1440;
  board.style.width=width+'px';
  const scale=!params.has('art')&&fit?Math.min(1,(el('stage').clientWidth-32)/width):1;
  board.style.transform=`scale(${scale})`;
  sheet.style.width=width*scale+'px';
  sheet.style.height=board.offsetHeight*scale+'px';
  el('fit').textContent=fit?`适宽 ${Math.round(scale*100)}%`:'原尺寸';
  el('fit').setAttribute('aria-pressed',String(fit));
}
const related={
  overview:['questions','moreMetrics','homeChecked','homeScope','homeZero','import'],tasks:['near','todo','filterMenu','evidence','inspected'],
  moreMetrics:['overview','questions','metricGuide','coverageDetail','riskDetail'],checkedMetrics:['homeChecked','diff'],
  scanning:['inspected','scanError'],scanError:['scanning','tasks'],inspected:['homeChecked','diff','todo'],
  homeChecked:['checkedMetrics','diff'],near:['nearDetail','nearCollect','nearTimeout','todo'],overdue:['todo','overview'],todo:['near','overdue','overview'],
  homeScope:['scope','scopeTodo','scopeMetrics'],homeZero:['zero'],homeLoading:['overview','homeError'],homeError:['homeLoading'],
  import:['importBusy','importDone','importFailed'],importBusy:['importDone','importFailed'],importFailed:['import','importBusy'],attach:['overview']
};
// Keep the originating artboard while reviewing an overlay or an import sequence.
let origin,configBack;
function show(){
  const previous=pages[current]?.id;
  const [target,asset]=location.hash.slice(1).split('/');
  current=Math.max(0,pages.findIndex(x=>x.id===target));
  const {id,title,group,ref,when,how,exit}=pages[current];
  controls.value=id;
  document.title=`${label(current)} ${title} · AI 监测工作台`;
  if(configIds.includes(id)){
    if(!configIds.includes(previous)){
      configBack=importIds.includes(previous)?previous:undefined;
      if(!configBack)origin=el('board').querySelector(':scope > :is(.shell,.before) .mastActions a[href="#sources"]')?previous:undefined;
    }
  }else if(importIds.includes(id)){
    if(!importIds.includes(previous)&&!(configIds.includes(previous)&&configBack===id))
      origin=el('board').querySelector(':scope > .shell .mastActions a[href="#import"]')?previous:undefined;
  }else if(questionIds.includes(id)){
    if(!questionIds.includes(previous))origin=homeIds.includes(previous)&&el('board').querySelector('.questionPanel')?previous:undefined;
  }else if(drawerIds.includes(id)){
    const withinSources=['coverageDetail','sourceDetail'].includes(previous)&&['coverageDetail','sourceDetail'].includes(id);
    if(!withinSources)origin=homeIds.includes(previous)&&el('board').querySelector('a[href="#'+id+'"]')?previous:undefined;
  }else origin=undefined;
  if(!configIds.includes(id))configBack=undefined;
  el('board').innerHTML=draw(id,origin,configBack,asset);
  for(const backdrop of el('board').querySelectorAll('.backdrop'))backdrop.inert=true;
  el('notes').innerHTML=`<div class="counter">${group}　${label(current)} / ${pages.length}</div><h2>${title}</h2><div class="ref">${ref}</div>
    ${[['出现条件',when],['内容与操作',how],['返回与恢复',exit]].map(([n,v])=>`<h3>${n}</h3><p>${v}</p>`).join('')}
    ${related[id]?`<h3>关联画板</h3><div class="related">${related[id].map(key=>jump(key,pages.find(p=>p.id===key).title+icon('ChevronRight'))).join('')}</div>`:''}
    <div class="hint">左右键翻页。导航和下钻链接切换示例画板，不执行实际业务操作。</div>`;
  el('prev').disabled=current===0;
  el('next').disabled=current===pages.length-1;
  sizeBoard();
  el('stage').scrollTo(0,0);
  window.scrollTo(0,0);
}
const go=delta=>{ if(pages[current+delta])location.hash=pages[current+delta].id };
el('prev').onclick=()=>go(-1);
el('next').onclick=()=>go(1);
controls.onchange=()=>location.hash=controls.value;
el('fit').onclick=()=>{fit=!fit;sizeBoard()};
el('annotate').onclick=()=>{
  el('notes').hidden=!el('notes').hidden;
  el('annotate').setAttribute('aria-pressed',String(!el('notes').hidden));
  sizeBoard();
};
window.addEventListener('hashchange',show);
window.addEventListener('resize',sizeBoard);
el('board').addEventListener('toggle',sizeBoard,true);
window.addEventListener('keydown',e=>{
  if(e.target.tagName==='SELECT'||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape')el('board').querySelector('.overlay .closeFrame')?.click();
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();go(e.key==='ArrowLeft'?-1:1)}
});
show();
document.fonts.ready.then(sizeBoard);
