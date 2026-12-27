// SPDX-License-Identifier: AGPL-3.0-or-later
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  function element(type, cls, text) {
    const el = document.createElement(type);
    el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  const ns = 'http://www.w3.org/2000/svg';
  function graphic(tag, attrs) {
    const node = document.createElementNS(ns, tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  }
  function icon(name) {
    const svg = graphic('svg', {class:'icon', 'aria-hidden':'true'});
    svg.append(graphic('use', {href:'#i-' + name}));
    return svg;
  }
  document.querySelectorAll('[data-icon]').forEach(node => node.replaceWith(icon(node.dataset.icon)));
  const specs = {
    channels: {name:'视频号', slots:[['主页和分享', '精确 3:4', 1080,1440]],
      title:'短标题', tip:'短标题避免使用中文逗号和顿号。', sample:'穿过松林，去湖边看日落'},
    bilibili: {name:'B 站', slots:[['首页推荐','4:3 · 误差 ≤ 3%',1440,1080],['个人空间','16:9 · 误差 ≤ 3%',1920,1080]],
      title:'视频标题',tip:'不超过 80 个字符，部分表情按两个字符计算。',sample:'一场日落的时间，穿过湖畔森林'},
    douyin: {name:'抖音', slots:[['竖版封面','高大于宽',1080,1440],['横版封面','宽大于高',1440,1080]],
      title:'视频标题',tip:'这里只检查标题是否为空，不判断内容。',sample:'一叶小舟驶进山间的落日'}
  };
  const platforms = [...document.querySelectorAll('[data-id]')];
  let current = 'channels';
  let buffers = Object.create(null);
  const preset = spec => spec.slots.map(([, ,w,h]) => ({width:String(w),height:String(h)}));
  function draft(id, sample) {
    const spec = specs[id];
    const covers = preset(spec);
    if (!sample) for (const c of covers) c.width = c.height = '';
    else if (id === 'douyin') covers[1] = {width:'1080',height:'1440'};
    else if (id === 'bilibili') covers[1] = {width:'',height:''};
    return {covers,title:sample ? spec.sample : '',tags:sample ? '山野，徒步，日落' : '',sample};
  }
  function tile(w,h) {
    const size = Math.min(40/w,46/h);
    const thumb = graphic('svg',{viewBox:'0 0 40 46',width:Math.round(w*size),height:Math.round(h*size),
      'aria-hidden':'true', preserveAspectRatio:'xMidYMid slice'});
    thumb.append(graphic('circle',{cx:27,cy:15,r:6,fill:'#ef9962'}),
      graphic('path',{d:'M0 30 14 13 24 26 31 20 40 32V46H0Z',fill:'#86b3a3'}),
      graphic('path',{d:'M0 31 11 24 24 34 40 19V46H0Z',fill:'#377565'}),
      graphic('path',{d:'M0 39 11 33 23 38 40 31V46H0Z',fill:'#184b41'}));
    const wrapper = element('span','tile');
    wrapper.append(thumb);
    return wrapper;
  }
  function renderCover([name, hint, w, h], index) {
    const box = element('div','cover');
    const info = element('div','cover-info');
    const labels = element('div','');
    labels.append(element('b','', name),element('small','', hint));
    info.append(tile(w,h), labels);
    const numbers = element('div','numbers');
    for (const key of ['width','height']) {
      const axis = key === 'width' ? '宽' : '高';
      const label = element('label','num',axis);
      const input = element('input','');
      Object.assign(input,{id:key+index, type:'text',inputMode:'numeric',autocomplete:'off',
        spellcheck:false,placeholder:'—',value:buffers[current].covers[index][key]});
      input.setAttribute('aria-label',name+'的'+axis+'度，像素');
      input.setAttribute('aria-describedby','note-cover'+index);
      function syncDimension() {
        if (!/^[0-9]{0,10}$/.test(input.value)) input.value = '';
        buffers[current].covers[index][key] = input.value;
        changed();
      }
      // Only validate an explicit paste in this field. Never request system access.
      input.addEventListener('paste', event => {
        event.preventDefault();
        const text = event.clipboardData?.getData('text/plain');
        const start = input.selectionStart, end = input.selectionEnd;
        if (!text || text.length > 10 || /[^0-9]/.test(text) ||
            input.value.length - (end - start) + text.length > 10) {
          input.value = '';
        } else {
          input.setRangeText(text, start, end, 'end');
        }
        syncDimension();
      });
      // Prevent a truncated prefix from being interpreted as a valid size.
      input.addEventListener('beforeinput', event => {
        if (!event.cancelable || event.data == null || event.isComposing) return;
        const count = input.value.length - (input.selectionEnd - input.selectionStart);
        if (/[^0-9]/.test(event.data) || event.data.length + count > 10) {
          event.preventDefault();
          input.value = '';
          syncDimension();
        }
      });
      input.addEventListener('input', syncDimension);
      label.append(input,element('i','','px'));
      if (key === 'height') numbers.append(element('span','times','×'));
      numbers.append(label);
    }
    box.append(info,numbers);
    return box;
  }

  function show(id) {
    current = id;
    const spec = specs[id], data = buffers[id];
    platforms.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.id===id)));
    $('covers').replaceChildren(...spec.slots.map(renderCover));
    $('title-label').textContent = spec.title;
    $('title').value = data.title;
    $('titleHint').textContent = spec.tip;
    $('title').setAttribute('aria-describedby','titleHint note-title');
    $('tags').value = data.tags;
    $('tags').setAttribute('aria-describedby','tagsHint note-tags');
    $('optional').textContent = id === 'bilibili' ? '必填 · 1–10 个' : '选填';
    $('platformName').textContent = spec.name;
    $('tagsHint').textContent = id === 'bilibili' ? '用逗号或换行分隔，每项最多 20 个字符，不要重复。' : '用逗号或换行分隔，不需要输入 # 号。';
    update();
  }
  function update() {
    const spec = specs[current], {title,tags,covers,sample} = buffers[current];
    $('sample').hidden = !sample;
    $('count').textContent = current === 'bilibili' ? title.length+' / 80' : title.length+' 个字符';
    const list = tags.trim() ? tags.trim().split(/[,，\n]/).map(x=>x.trim()) : [];
    const result = VideoPreflight.check({platform:current,title,tags:list,covers});
    const good = result.filter(x=>x.ok).length;
    const todo = result.length-good;
    const empty = !title && !tags && !covers.some(c => c.width || c.height);
    $('status').textContent = empty ? '等待输入' : (todo ? todo + ' 项待调整' : '全部通过');
    $('progress').textContent = empty ? '填写后自动检查' : '已通过 '+good+' / '+result.length+' 项';
    const nodes = result.map(({field, ok, message}) => {
      const index = field==='cover1' ? 1 : 0;
      const isCover = field.startsWith('cover');
      const label = isCover ? (current === 'channels' ? '封面比例' : spec.slots[index][0]) :
        field === 'title' ? spec.title : '话题';
      const targets = isCover ? [$('width'+index),$('height'+index)] : [$(field)];
      for (const target of targets) target.setAttribute('aria-invalid',String(!ok && !empty));
      const button = element('button','check' + (!ok && !empty ? ' problem' : ''));
      const badge = element('span','badge');
      if (empty && !ok) badge.classList.add('waiting');
      badge.append(icon(ok ? 'ok' : empty ? 'right' : 'warn'));
      const line = element('span','line');
      const note = element('small','',message);
      note.id = 'note-'+field;
      line.append(element('b','',label),note);
      button.append(badge,line,icon('right'));
      button.setAttribute('aria-label',label+'，'+(ok?'通过':empty?'待填写':'待调整')+'。'+message+' 点击定位。');
      button.addEventListener('click',() => {
        const target = targets.find(input=>!input.value) || targets[0];
        target.focus();
        if (isCover) target.select();
      });
      return button;
    });
    $('checks').replaceChildren(...nodes);
  }
  function changed() {
    buffers[current].sample = false;
    update();
  }
  function reset(sample) {
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    buffers = Object.create(null);
    for (const id of Object.keys(specs)) buffers[id] = draft(id,sample);
    show(current);
  }
  platforms.forEach(button=>button.addEventListener('click',()=>show(button.dataset.id)));
  for (const id of ['title','tags']) $(id).addEventListener('input', () => {
    buffers[current][id] = $(id).value;
    changed();
  });
  $('clear').addEventListener('click',()=>reset(false));
  $('presets').addEventListener('click',()=>{
    buffers[current].covers = preset(specs[current]);
    buffers[current].sample = false;
    show(current);
  });
  function loadExample() {
    buffers[current] = draft(current,true);
    show(current);
  }
  $('example').addEventListener('click',()=>{
    const d = buffers[current];
    if (!d.sample && (d.title || d.tags || d.covers.some(c=>c.width||c.height))) $('replace').showModal();
    else loadExample();
  });
  $('cancel').addEventListener('click',()=>$('replace').close());
  $('confirm').addEventListener('click',()=>{ $('replace').close(); loadExample(); });
  $('help').addEventListener('click',()=>$('info').showModal());
  for (const id of ['close','done']) $(id).addEventListener('click',()=>$('info').close());
  for (const event of ['drop','dragover']) document.addEventListener(event, e=>e.preventDefault());
  window.addEventListener('pagehide',()=>reset(false));
  window.addEventListener('pageshow',e=>{ if(e.persisted){ current='channels'; reset(true); } });
  reset(true);
})();
