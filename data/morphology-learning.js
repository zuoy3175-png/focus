/* Readable presentation of reviewed vocabulary records. Does not change the corpus or progress. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VocabularyLearning = api;
})(typeof window === 'object' ? window : this, function () {
  'use strict';
  var cache = new WeakMap();
  // Rephrased only from the existing reviewed notes. Historical connections are not literal translations.
  var connections = {
    unethical: 'un- 表示“不”，ethical 表示“道德的”，所以 unethical 是“不道德的”。eth- 与“性格、习俗”的历史来源有关，-ic、-al 是形容词词尾。',
    consistent: '用 sist- 的“站稳、保持”联系“一致、一贯”来记忆。这里的 con- 起强调作用，不要只理解为“一起”。',
    competent: '历史词义中的“相合、适合”联系到今天的“有能力、能胜任”。这不是把现代 compete 的“竞争”义直接加上词尾。',
    battery: 'batt- 的历史意思是“击打”，可以帮助联系“炮组”这个义项。“电池”义不能直接从“击打”推出，需要另外记住。',
    compact: 'com- 联系“一起”，pact- 联系“固定、连接”，可帮助记住“紧密、紧凑、压实”。名词“契约”的来源不同，不要把两个意思混成一种拆法。',
    priceless: 'price 是“价格”，-less 表示“没有”。这里指无法用价格衡量，所以是“无价的”，不是“没有价值”。',
    server: 'serve 是“提供服务”，-er 表示做这件事的人或物。服务器就是提供服务的计算机；serve 加 -er 时去掉词尾 e。',
    inexhaustible: 'in- 表示“不”，exhaust 联系“耗尽”，-ible 表示“能够被……的”。不能被耗尽，就是“用不完的、无穷无尽的”。haust 是历史上变化后的词根。',
    inevitable: 'in- 表示“不”，evitable 联系“可以避免”。不能避免，就是“不可避免的、必然的”；vit- 是“避开”的历史词根。',
    corrosion: 'cor- 起加强作用，ros- 联系“啃蚀”，-ion 表示动作或结果。把材料被逐渐啃蚀的过程联系到“腐蚀、锈蚀”；ros- 是词形变化后的历史词根。',
    portable: 'port- 表示“携带、搬运”，-able 表示“可以被……的”。可以搬动、携带，就能帮助记住“可移动的”。',
    fearless: 'fear 是“恐惧”，-less 表示“没有”。没有恐惧，就是“无畏的、大胆的”。',
    wildfire: 'wild 联系“野外”，fire 是“火”，两个词基组成“野外的火”，也就是“野火”。',
    absolutely: '直接用 absolute（完全的、绝对的）加 -ly 来记。“完全、毫无保留地肯定”可帮助联系回答中的“当然”。ab-、solut- 是更早的“离开、解开”的历史片段。',
    obesity: 'es- 联系“吃”的历史词形，-ity 表示状态。但早期词义的演变尚不确定，不能把 obesity 硬解释成“吃得过多”。本词直接记为“肥胖”。',
    prosperity: 'sper- 联系历史上的“兴旺”，-ity 表示状态，所以可以用“兴旺的状态”帮助记住“繁荣”。这里不能把 sper- 当成“希望”的词根。',
    imminent: '用“悬在上方、正在逼近”联系“即将来临”。这里 im- 不是“不”，min- 也不是“小”；只看已核实的历史片段。',
    inherent: 'in- 联系“在内”，her- 联系“粘附”。紧密附着于事物本身，可帮助记住“固有的、内在的”；这里 in- 不表示否定。',
    evolution: 'e- 联系“向外”，volu- 联系“卷动、展开”，-tion 表示动作。历史上的“展开”后来发展出“演变、发展”等意思；生物“进化”义需要结合整词释义记。',
    tuition: 'tuit- 的历史意思是“保护、照料”。早期的“看护”后来联系到“教学、指导”和“学费”；不能把学费简单当成“保护”的字面意思。',
    inhale: '直接把“朝内呼吸”联系到“吸入”。hal- 提示历史上的“呼吸”，并可与 exhale（呼出）一起记；没有依据的剩余字母不补拆。',
    superficial: 'super- 在这里表示“在上面”，联系“表面”，再帮助记住“肤浅”。它不是“超级”的意思，其余部分不强行拆成新词根。',
    defy: 'de- 是已核实的历史前缀；这个词的早期来源与“信任、依赖”有关。“背弃信任”到“挑战、蔑视”的具体演变只是一种可能解释，不能当成确定事实。'
  };
  function cleanNote(note) {
    return String(note || '')
      .replace(/(?:根据|据)?\s*《?(?:美国传统词典|韦氏(?:词典)?|柯林斯(?:词典)?|牛津(?:词典)?|剑桥(?:词典)?)》?(?:第[一二三四五六七八九十\d]+版)?/g, '')
      .replace(/(?:根据|据)?\s*\b(?:Merriam[- ]Webster|American Heritage(?: Dictionary)?|Collins|Colins|Oxford(?: Dictionary)?|Cambridge(?: Dictionary)?|Etymonline|Wiktionary|Longman)/gi, '')
      .replace(/(?:根据|据)?\s*\b(?:MW|AHD|OED|OALD|CED|COBUILD)\d?(?=[^A-Z]|$)/g, '')
      .replace(/^[\s\/&，、：；及与和]+/, '')
      .replace(/[、及与和]\s*(?=明确|确认|说明|指出|记录|追溯)/g, '')
      .replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1')
      .replace(/\s{2,}/g, ' ').trim();
  }
  function meaning(definition) {
    return String(definition || '').replace(/^(?:(?:adj|adv|n|v|vt|vi|prep|pron|conj|interj)\.\s*)+/i, '').trim();
  }
  function uncertain(note) { return /不确定|假说|或许|可能|perhaps|probably|uncertain|unknown|或原指/i.test(note); }
  // Only individually checked, self-contained sentences from the existing notes.
  // Research shorthand cannot become a memory explanation merely because it says “联系” or “到”.
  var checkedBridges = new Set([
    '毡布用来滤液，联系过滤',
    '从力量占优势，可联系现义“盛行、普遍存在”',
    '从抬起负担可联系缓解压力、减轻痛苦，接替职责也涉及解除负担',
    '来源的“返回、回收”联系收入、税收及收益',
    '由“使活动容易”联系设施',
    '由物体相撞发展为观点等冲突、抵触',
    '“攀越”联系超出范围、超越限制',
    '相撞、交战联系战斗，也发展为意见冲突、不相容',
    '在等级中排在下方，联系到“下级、从属的”，也能帮助记住“使处于次要地位”',
    '由“偏离中心”联系到行为偏离常规，即“古怪的、古怪的人”',
    '“家庭的、家养的”直接保留家义，“国内的、本国的”可联系到本国范围',
    '逐步展开、发展联系现在的“演变、发展、进化”',
    '在品格上不受损、不违背原则，可帮助联系“正直、诚实”',
    '此词意为令人恢复精神、令人耳目一新',
    '阐明联系使内容清楚',
    '本义网状结构，延伸为相连系统、广播网络',
    '从充分抓住到理解',
    '从脑中显现想象到不寻常，并扩展为极好',
    '从适合、身体位置发展为姿态与态度',
    '关闭过程到结束、形成推断或议定'
  ]);
  function readableBridge(note) {
    if (uncertain(note)) return '';
    var clauses = cleanNote(note).split(/[。；;]/).map(function (s) { return s.trim(); });
    var bridge = clauses.find(function (s) { return checkedBridges.has(s); });
    return bridge ? bridge + '。' : '';
  }
  function explain(word, entry, definition) {
    word = String(word || '');
    var e = entry && typeof entry === 'object' ? entry : {};
    var key = word + '\u0000' + String(definition || '');
    var saved = cache.get(e); if (saved && saved.has(key)) return saved.get(key);
    var reviewed = e.reviewed === true && Array.isArray(e.sources) && e.sources.some(function (url) { return typeof url === 'string' && /^https?:\/\//.test(url); });
    var types = {derivation:'modern',etymology:'historical',compound:'compound',family:'family'};
    var type = reviewed && Object.prototype.hasOwnProperty.call(types, e.kind) ? types[e.kind] : 'whole';
    var parts = type === 'whole' ? [] : Array.from(Array.isArray(e.parts) ? e.parts : []).filter(function (p) {
      return p && typeof p.text === 'string' && p.text && typeof p.meaning === 'string';
    }).map(function (p) { return {text:p.text,meaning:cleanNote(p.meaning),kind:p.kind}; });
    var complete = type !== 'whole' && type !== 'family' && parts.length > 1 && parts.map(function (p) { return p.text; }).join('') === word;
    var wholeMeaning = meaning(definition), detailed = reviewed ? cleanNote(e.note || e.reason) : '';
    var connection = type === 'whole' ? '没有可靠的词根词缀拆解。直接记住拼写和释义。' :
      type === 'family' ? '把这个词与同组关联词一起记。本词表示“' + wholeMeaning + '”，不把词族关系当成词根词缀拆分。' :
      (Object.prototype.hasOwnProperty.call(connections, word) ? connections[word] : '') || readableBridge(e.note);
    if (!connection) {
      if (type === 'modern' || type === 'compound') {
        connection = (type === 'compound' ? '由这些词基组成，' : '结合上面的词基和词缀，') + '记住本词的意思：“' + wholeMeaning + '”。具体词义以整词释义为准。';
      } else {
        connection = '用上面的历史片段辅助记住“' + wholeMeaning + '”。整词含义不能只靠各片段逐字相加。';
      }
    }
    if (!Object.prototype.hasOwnProperty.call(connections, word) && type === 'historical' && uncertain(e.note)) connection += '更早的来源或演变仍有不确定性，不把推测当成确定事实。';
    var result = {
      title:type === 'whole' ? '直接记忆' : type === 'compound' ? '合成词怎么记' : type === 'family' ? '关联词怎么记' : '词根词缀怎么记',
      type:type, complete:complete, segmentation:complete ? parts.map(function (p) { return p.text; }).join(' + ') : word,
      partLabel:complete ? '拆分与含义' : type === 'family' ? '关联词与含义' : '已知片段与含义',
      parts:parts, connection:connection, detailedNote:detailed,
      guidance:type === 'historical' ? '历史来源：这些片段帮助理解单词的来历，不一定是现代英语中的直接构词。' :
        type === 'modern' ? '现代构词：用词基和词缀理解这个词。' :
        type === 'compound' ? '合成词：把组成它的词基一起记。' :
        type === 'family' ? '词族关联：一起记相关词，保留各自的准确意思。' : '',
      partialGuidance:type === 'historical' && !complete ? '只显示已有依据的片段，其余字母不硬拆。' : ''
    };
    if (!saved) {saved = new Map();cache.set(e,saved);} saved.set(key,result);
    return result;
  }
  return {explain:explain,cleanNote:cleanNote};
});
