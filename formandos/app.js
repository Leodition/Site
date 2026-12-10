const $ = id => document.getElementById(id);
const api = 'https://abclva.leodition.com.br/api/formandos';
const lightbox = $('lightbox');
const loading = $('loading');
const gallery = $('gallery');
const labels = { 'com-nome': 'Com nome', 'sem-nome': 'Sem nome' };
let classView;
let activeRoute = {screen:'home'};
const classCache = new Map();
let extrasCache;
let navigationToken = 0;

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}
function button(label, handler, className = 'secondary') {
  const node = element('button', label, className);
  node.type = 'button';
  node.addEventListener('click', handler);
  return node;
}
function statusMessage() {
  const node = element('p', '', 'message');
  node.setAttribute('role', 'status');
  return node;
}
lightbox.querySelector('button').onclick = goBack;
lightbox.addEventListener('cancel', event => { event.preventDefault(); goBack(); });
loading.addEventListener('cancel', event => event.preventDefault());

async function request(path) {
  const response = await fetch(api + path, { credentials: 'omit', signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).erro || 'Não foi possível carregar. Tente novamente.');
  return response;
}
async function downloadFile(path, filename, trigger, status) {
  trigger.disabled = true;
  status.textContent = '';
  try {
    const url = URL.createObjectURL(await (await request(path)).blob());
    const link = element('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (error) {
    status.textContent = error.message || 'Não foi possível baixar o arquivo.';
  } finally {
    trigger.disabled = false;
  }
}
function photoPath(turma, photo) {
  return '/galerias/' + turma + '/foto/' + encodeURIComponent(photo.aluno) + '/' + photo.slot +
    '?versao=' + encodeURIComponent(photo.variant || 'sem-nome');
}
function photoCard(path, label, filename, status) {
  const card = element('article', '', 'card');
  const img = element('img');
  img.alt = label;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.src = api + path;
  const preview = button('', () => navigate({...activeRoute, photo:{path,label}}), 'photo');
  preview.setAttribute('aria-label', 'Ampliar ' + label);
  preview.append(img);
  const download = button('Baixar imagem', () => downloadFile(path, filename, download, status));
  card.append(preview, download);
  return card;
}
function zipControls(turma, photos, status, aluno) {
  const toolbar = element('div', '', 'toolbar downloads');
  const path = '/galerias/' + turma + '/zip' + (aluno ? '?aluno=' + encodeURIComponent(aluno) : '');
  for (const [variant, label] of [
    ['', aluno ? 'Baixar todas as minhas imagens' : 'Baixar todas as imagens da turma'],
    ['com-nome', 'Baixar imagens com nome'],
    ['sem-nome', 'Baixar imagens sem nome']
  ]) {
    const control = button(label, () => {
      const endpoint = path + (variant ? (aluno ? '&' : '?') + 'versao=' + variant : '');
      const link = element('a');
      link.href = api + endpoint;
      document.body.append(link);
      link.click();
      link.remove();
      status.textContent = 'Download do ZIP iniciado.';
    }, variant ? 'secondary' : 'primary');
    control.disabled = !photos.some(photo => !variant || (photo.variant || 'sem-nome') === variant);
    toolbar.append(control);
    if (!aluno && !variant && activeRoute.screen !== 'all') {
      const overview = button('Visualizar fotos de todos', () => navigate({screen:'all', turma}));
      overview.disabled = !photos.length;
      toolbar.append(overview);
    }
  }
  return toolbar;
}
function display(...children) {
  gallery.replaceChildren(...children);
  $('home').hidden = true;
  gallery.hidden = false;
  gallery.querySelector('h2').focus({preventScroll: true});
  window.scrollTo({top: 0, behavior: 'instant'});
}
function heading(text) {
  const title = element('h2', text);
  title.tabIndex = -1;
  return title;
}
function returnHome() {
  gallery.querySelectorAll('video').forEach(video => video.pause());
  gallery.hidden = true;
  gallery.replaceChildren();
  $('home').hidden = false;
  classView?.trigger.focus();
  window.scrollTo({top: 0, behavior: 'instant'});
}
function showStudent(student, trigger) {
  const { turma, result } = classView;
  const photos = result.photos.filter(photo => photo.aluno === student.id);
  const status = statusMessage();
  const back = button('Voltar à lista da turma', goBack);
  const title = heading(student.nome);
  const content = [element('p', 'TURMA ' + turma, 'overline'), title, back,
    zipControls(turma, photos, status, student.id), status];
  if (!photos.length) content.push(element('p', 'As imagens deste aluno ainda não foram publicadas. Volte em breve.'));
  for (const variant of ['com-nome', 'sem-nome']) {
    const group = photos.filter(photo => (photo.variant || 'sem-nome') === variant);
    if (!group.length) continue;
    const section = element('section', '', 'student-group');
    section.append(element('h3', 'Imagens ' + labels[variant].toLowerCase()));
    const cards = element('div', '', 'cards');
    for (const photo of group) {
      cards.append(photoCard(photoPath(turma, photo), student.nome + ' · ' + labels[variant] + ' · Imagem ' + photo.slot,
        student.nome.replace(/[^\p{L}\p{N}-]+/gu, '-') + '-' + variant + '-' + photo.slot + '.' + photo.extension, status));
    }
    section.append(cards);
    content.push(section);
  }
  display(...content);
}
function showClass() {
  const { turma, result } = classView;
  const status = statusMessage();
  const students = [...result.students].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const search = element('input');
  search.type = 'search';
  search.placeholder = 'Digite seu nome';
  search.setAttribute('aria-label', 'Buscar aluno pelo nome');
  const list = element('ul', '', 'student-list');
  const count = element('p', '', 'list-count');
  count.setAttribute('role', 'status');
  const normalized = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  function render() {
    const filtered = students.filter(student => normalized(student.nome).includes(normalized(search.value)));
    list.replaceChildren(...filtered.map(student => {
      const item = element('li');
      const photos = result.photos.filter(photo => photo.aluno === student.id);
      const open = button('', () => navigate({screen:'student',turma,aluno:student.id}), 'student-link');
      open.dataset.student = student.id;
      open.append(element('span', student.nome), element('small', photos.length ? photos.length + (photos.length === 1 ? ' imagem · Abrir álbum' : ' imagens · Abrir álbum') : 'Aguardando imagens'));
      item.append(open);
      return item;
    }));
    count.textContent = filtered.length + (filtered.length === 1 ? ' aluno' : ' alunos');
    if (!filtered.length) list.append(element('li', 'Nenhum aluno encontrado. Tente outra parte do nome.', 'empty'));
  }
  search.oninput = render;
  render();
  const extras = element('section', '', 'extras-section');
  extras.append(element('h3', 'Edições extras e bastidores'),
    element('p', 'Outras versões, montagens e registros das turmas.'),
    button('Ver edições extras e bastidores', () => navigate({screen:'extras',turma})));
  const content = [
    element('div', '', 'toolbar'), heading('Turma ' + turma),
    element('p', 'Encontre seu nome para abrir e baixar apenas suas imagens.'),
    zipControls(turma, result.photos, status), status
  ];
  content[0].append(button('Voltar às turmas', goBack));
  if (result.video) {
    const section = element('details', '', 'class-video');
    const video = element('video');
    video.controls = true;
    video.preload = 'none';
    video.playsInline = true;
    video.src = api + '/galerias/' + turma + '/video';
    const link = element('a', 'Baixar vídeo da turma', 'secondary');
    link.href = video.src + '?download=1';
    section.append(element('summary', 'Assistir ao vídeo da turma'), video, link);
    section.addEventListener('toggle', () => { if (!section.open) video.pause(); });
    content.push(section);
  }
  content.push(element('h3', 'Alunos da turma'), search, count, list, extras);
  display(...content);
}
function showExtras(trigger) {
  return async result => {
    const status = statusMessage();
    const cards = element('div', '', 'cards');
    result.photos.forEach(({id, extension}, index) => cards.append(photoCard('/extras/' + id,
      'Edição extra ' + (index + 1), 'formandos-extra-' + id + '.' + extension, status)));
    const back = button('Voltar', goBack);
    display(heading('Edições extras e bastidores'), back,
      element('p', 'Outras versões, montagens e registros das turmas.'), status,
      result.photos.length ? cards : element('p', 'As edições extras aparecem aqui assim que forem publicadas.'));
  };
}

function showAllPhotos() {
  const {turma,result} = classView;
  const status = statusMessage();
  const groups = new Map();
  for (const photo of result.photos) {
    if (!groups.has(photo.aluno)) groups.set(photo.aluno, []);
    groups.get(photo.aluno).push(photo);
  }
  const content = [
    heading('Fotos de todos · Turma ' + turma),
    button('Voltar à lista da turma', goBack),
    element('p', 'Todas as imagens publicadas da turma, organizadas por aluno. Toque numa imagem para ampliar.'),
    zipControls(turma, result.photos, status), status
  ];
  const students = [...result.students].sort((a,b) => a.nome.localeCompare(b.nome,'pt-BR'));
  for (const student of students) {
    const photos = groups.get(student.id);
    if (!photos?.length) continue;
    const section = element('section','','student-group');
    const cards = element('div','','cards');
    section.append(element('h3',student.nome));
    for (const photo of photos) {
      const variant = photo.variant || 'sem-nome';
      const card = photoCard(photoPath(turma,photo),
        student.nome + ' · ' + labels[variant] + ' · Imagem ' + photo.slot,
        student.nome.replace(/[^\p{L}\p{N}-]+/gu,'-') + '-' + variant + '-' + photo.slot + '.' + photo.extension,status);
      card.append(element('p',labels[variant],'photo-caption'));
      cards.append(card);
    }
    section.append(cards,button('Abrir álbum de ' + student.nome,
      () => navigate({screen:'student',turma,aluno:student.id})));
    content.push(section);
  }
  if (!groups.size) content.push(element('p','Esta turma ainda não tem imagens publicadas.'));
  display(...content);
}

const historyMarker = 'formandos-2026-v2';
function routeFromLocation() {
  const params = new URLSearchParams(location.hash.slice(1));
  const turma = params.get('turma');
  if (params.get('vista') === 'extras') return {screen:'extras',...(['91','92','93'].includes(turma)?{turma}:{})};
  if (!['91','92','93'].includes(turma)) return {screen:'home'};
  if (params.get('aluno')) return {screen:'student',turma,aluno:params.get('aluno')};
  return {screen:params.get('fotos') === 'todas' ? 'all' : 'class',turma};
}
function routeURL(route) {
  const params = new URLSearchParams();
  if (route.turma) params.set('turma',route.turma);
  if (route.screen === 'student') params.set('aluno',route.aluno);
  if (route.screen === 'all') params.set('fotos','todas');
  if (route.screen === 'extras') params.set('vista','extras');
  return location.pathname + location.search + (params.size ? '#' + params.toString() : '');
}
function snapshot() {
  const state = history.state;
  if (state?.portal !== historyMarker) return;
  const search = gallery.querySelector('input[type="search"]');
  const active = document.activeElement;
  history.replaceState({...state,scrollY:window.scrollY,search:search?.value || '',
    focusStudent:active?.dataset?.student || '',focusClass:active?.dataset?.class || ''},'',location.href);
}
function navigate(route,{replace=false}={}) {
  snapshot();
  const depth = history.state?.portal === historyMarker ? history.state.depth : 0;
  const state = {portal:historyMarker,depth:replace?depth:depth+1,route,
    scrollY:route.photo ? window.scrollY : 0,search:''};
  history[replace?'replaceState':'pushState'](state,'',routeURL(route));
  return renderRoute(route,state);
}
function goBack() {
  if (history.state?.portal === historyMarker && history.state.depth > 0) history.back();
  else navigate({screen:'home'},{replace:true});
}
async function renderRoute(route,state={}) {
  const token = ++navigationToken;
  if (lightbox.open) lightbox.close();
  gallery.querySelectorAll('video').forEach(video => video.pause());
  activeRoute = route;
  $('message').textContent = '';
  try {
    if (route.screen === 'home') {
      returnHome();
    } else if (route.screen === 'extras') {
      if (!extrasCache) {
        if (!loading.open) loading.showModal();
        extrasCache = await (await request('/extras')).json();
      }
      if (token !== navigationToken) return;
      await showExtras()(extrasCache);
    } else {
      let result = classCache.get(route.turma);
      if (!result) {
        if (!loading.open) loading.showModal();
        result = await (await request('/galerias/' + route.turma)).json();
        if (!Array.isArray(result.students)) throw new Error('A lista está sendo atualizada. Tente novamente em instantes.');
        classCache.set(route.turma,result);
      }
      if (token !== navigationToken) return;
      classView = {turma:route.turma,result,trigger:document.querySelector('[data-class="' + route.turma + '"]')};
      if (route.screen === 'student') {
        const student = result.students.find(row=>row.id===route.aluno);
        if (!student) throw new Error('Aluno não encontrado nesta turma.');
        showStudent(student);
      } else if (route.screen === 'all') showAllPhotos();
      else showClass();
    }
    if (token !== navigationToken) return;
    if (route.screen === 'class' && state.search) {
      const search = gallery.querySelector('input[type="search"]');
      search.value = state.search;
      search.dispatchEvent(new Event('input'));
    }
    const focus = state.focusStudent ? gallery.querySelector('[data-student="' + CSS.escape(state.focusStudent) + '"]')
      : state.focusClass ? document.querySelector('[data-class="' + CSS.escape(state.focusClass) + '"]') : null;
    focus?.focus({preventScroll:true});
    window.scrollTo({top:state.scrollY || 0,behavior:'instant'});
    if (route.photo) {
      const image = lightbox.querySelector('img');
      image.src = api + route.photo.path;
      image.alt = route.photo.label;
      lightbox.showModal();
    }
  } catch (error) {
    if (token !== navigationToken) return;
    display(heading('Não foi possível abrir esta página'),
      button('Voltar',goBack),
      element('p',error.name === 'TimeoutError' ? 'O portal demorou para responder. Tente novamente.' : error.message,'message'),
      button('Tentar novamente',()=>renderRoute(route,state)));
  } finally {
    if (token === navigationToken && loading.open) loading.close();
    if (token === navigationToken && !gallery.hidden && !route.photo && !state.focusStudent) gallery.querySelector('h2')?.focus({preventScroll:true});
  }
}
window.addEventListener('popstate',event=>{
  const state = event.state?.portal === historyMarker ? event.state
    : {portal:historyMarker,depth:0,route:routeFromLocation(),scrollY:0};
  if (event.state?.portal !== historyMarker) history.replaceState(state,'',location.href);
  renderRoute(state.route,state);
});
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
document.querySelectorAll('[data-class]').forEach(control=>{
  control.addEventListener('click',()=>navigate({screen:'class',turma:control.dataset.class}));
});
$('extrasButton').onclick = ()=>navigate({screen:'extras'});
const initialState = history.state?.portal === historyMarker ? history.state
  : {portal:historyMarker,depth:0,route:routeFromLocation(),scrollY:0};
history.replaceState(initialState,'',routeURL(initialState.route));
renderRoute(initialState.route,initialState);
