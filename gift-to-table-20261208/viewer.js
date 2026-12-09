const byId = id => document.getElementById(id);
const video = byId('video');
const episode = byId('episode');
const timeline = byId('timeline');
const playhead = byId('playhead');
const scrubber = byId('scrubber');
const error = byId('error');
const taskFilter = byId('task-filter');
const dateFilter = byId('date-filter');
let entries = [];
let current;
let language = 'zh';
let blocks = [];
let rows = [];
let activeIndex = -2;

const format = seconds => {
  const centis = Math.floor(seconds * 100 + 1e-7);
  return `${Math.floor(centis / 6000)}:${(centis % 6000 / 100).toFixed(2).padStart(5, '0')}`;
};
const caption = segment => segment.caption.overall[language] ?? segment.caption.overall.en;
const duration = () => Number.isFinite(video.duration) ? video.duration : current.duration;

function sync() {
  if (!current) return;
  const time = video.currentTime;
  const total = duration();
  byId('clock').textContent = `${format(time)} / ${format(total)} · 帧 ${Math.floor(time * current.fps)}`;
  scrubber.value = time;
  playhead.style.left = `${Math.min(100, time / total * 100)}%`;
  const index = current.segments.findIndex(s => time >= s.start_time && (time < s.end_time || (video.ended && s.end_time === current.duration)));
  if (activeIndex === index) return;
  for (const buttons of [blocks, rows]) {
    buttons[activeIndex]?.classList.remove('active');
    buttons[index]?.classList.add('active');
  }
  activeIndex = index;
  byId('caption').textContent = index < 0 ? '当前时间没有标注' : caption(current.segments[index]);
}

function seek(time) {
  if (current) video.currentTime = Math.max(0, Math.min(duration(), time));
  sync();
}

function render() {
  if (!current) return;
  byId('command').textContent = current.command[language];
  const list = byId('segments');
  timeline.replaceChildren();
  list.replaceChildren();
  rows = [];
  blocks = current.segments.map((s, index) => {
    const interval = `${format(s.start_time)} – ${format(s.end_time)}`;
    const block = document.createElement('button');
    block.className = 'segment';
    block.style.left = `${s.start_time / duration() * 100}%`;
    block.style.width = `${Math.max(0, Math.min(duration(), s.end_time) - s.start_time) / duration() * 100}%`;
    block.textContent = index + 1;
    block.title = `${interval} · ${caption(s)}`;
    block.setAttribute('aria-label', block.title);
    block.onclick = event => { event.stopPropagation(); seek(s.start_time); };
    timeline.append(block);
    const item = document.createElement('li');
    const row = document.createElement('button');
    const range = document.createElement('span');
    range.className = 'interval';
    range.textContent = interval;
    row.append(range, caption(s));
    row.onclick = () => seek(s.start_time);
    item.append(row);
    list.append(item);
    rows.push(row);
    return block;
  });
  timeline.append(playhead);
  scrubber.disabled = false;
  scrubber.max = duration();
  activeIndex = -2;
  sync();
}

function selectEpisode(index) {
  current = entries[index];
  episode.selectedIndex = index;
  byId('prev').disabled = index === 0;
  byId('next').disabled = index === entries.length - 1;
  error.hidden = true;
  const url = new URL(location.href);
  url.searchParams.set('video', current.id);
  for (const [key, filter] of [['task', taskFilter], ['date', dateFilter]]) {
    if (filter.value) url.searchParams.set(key, filter.value);
    else url.searchParams.delete(key);
  }
  if (location.protocol !== 'file:') history.replaceState(null, '', url);
  video.src = current.video;
  render();
}

timeline.onclick = event => {
  if (!current) return;
  const bounds = timeline.getBoundingClientRect();
  seek((event.clientX - bounds.left) / bounds.width * duration());
};
scrubber.oninput = () => seek(Number(scrubber.value));
episode.onchange = () => selectEpisode(episode.selectedIndex);
byId('prev').onclick = () => selectEpisode(episode.selectedIndex - 1);
byId('next').onclick = () => selectEpisode(episode.selectedIndex + 1);
byId('language').onclick = event => {
  language = language === 'zh' ? 'en' : 'zh';
  event.currentTarget.textContent = language === 'zh' ? 'EN' : '中文';
  render();
};
for (const event of ['timeupdate', 'seeking', 'seeked', 'ended']) video.addEventListener(event, sync);
video.addEventListener('loadedmetadata', render);
function showError(message) {
  error.hidden = false;
  error.textContent = message;
}
video.addEventListener('error', () => current && showError('无法播放此视频。请刷新页面重试，或切换到另一条录制。'));

function filterEpisodes(requested) {
  const task = taskFilter.value;
  const date = dateFilter.value;
  entries = captionEntries.filter(entry => (!task || entry.task === task) && (!date || entry.date === date));
  episode.replaceChildren();
  for (const [index, entry] of entries.entries()) {
    episode.add(new Option(`${index + 1} / ${entries.length} · ${entry.id}`, entry.id));
  }
  byId('subset-count').textContent = `${entries.length} / ${captionEntries.length} 条录制`;
  episode.disabled = entries.length === 0;
  if (entries.length) {
    selectEpisode(Math.max(0, entries.findIndex(entry => entry.id === requested)));
    return;
  }
  current = undefined;
  video.removeAttribute('src');
  video.load();
  error.hidden = true;
  byId('prev').disabled = byId('next').disabled = true;
  byId('command').textContent = '';
  byId('clock').textContent = '';
  byId('caption').textContent = '该任务在所选日期没有录制。';
  timeline.replaceChildren();
  byId('segments').replaceChildren();
  scrubber.disabled = true;
  scrubber.value = 0;
  const url = new URL(location.href);
  url.searchParams.delete('video');
  url.searchParams.set('task', task);
  url.searchParams.set('date', date);
  if (location.protocol !== 'file:') history.replaceState(null, '', url);
}
taskFilter.onchange = dateFilter.onchange = () => filterEpisodes(current?.id);

const query = new URLSearchParams(location.search);
for (const [key, filter] of [['task', taskFilter], ['date', dateFilter]]) {
  const value = query.get(key);
  if (Array.from(filter.options).some(option => option.value === value)) filter.value = value;
}
filterEpisodes(query.get('video'));
