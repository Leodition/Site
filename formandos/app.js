const $ = id => document.getElementById(id);
const api = 'https://abclva.leodition.com.br/api/formandos';
const lightbox = $('lightbox');
const loading = $('loading');
const gallery = $('gallery');
const labels = { 'com-nome': 'Com nome', 'sem-nome': 'Sem nome' };
let classView;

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
lightbox.querySelector('button').onclick = () => lightbox.close();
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
  const preview = button('', () => {
    const image = lightbox.querySelector('img');
    image.src = img.src;
    image.alt = label;
    lightbox.showModal();
  }, 'photo');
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
  const back = button('Voltar à lista da turma', () => {
    showClass();
    const target = gallery.querySelector('[data-student="' + CSS.escape(student.id) + '"]');
    target?.focus();
  });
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
      const open = button('', () => showStudent(student), 'student-link');
      open.dataset.student = student.id;
      open.append(element('span', student.nome), element('small', photos.length ? photos.length + ' imagens · Abrir álbum' : 'Aguardando imagens'));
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
    button('Ver edições extras e bastidores', event => openGallery(null, event.currentTarget)));
  const content = [
    element('div', '', 'toolbar'), heading('Turma ' + turma),
    element('p', 'Encontre seu nome para abrir e baixar apenas suas imagens.'),
    zipControls(turma, result.photos, status), status
  ];
  content[0].append(button('Voltar às turmas', returnHome));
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
    const back = button(classView ? 'Voltar à lista da turma' : 'Voltar às turmas', () => classView ? showClass() : returnHome());
    display(heading('Edições extras e bastidores'), back,
      element('p', 'Outras versões, montagens e registros das turmas.'), status,
      result.photos.length ? cards : element('p', 'As edições extras aparecem aqui assim que forem publicadas.'));
  };
}
async function openGallery(turma, trigger) {
  const status = $('message');
  status.textContent = '';
  trigger.disabled = true;
  loading.showModal();
  try {
    const result = await (await request(turma ? '/galerias/' + turma : '/extras')).json();
    if (turma) {
      if (!Array.isArray(result.students)) throw new Error('A lista está sendo atualizada. Tente novamente em instantes.');
      classView = {turma, result, trigger};
      showClass();
    } else {
      await showExtras(trigger)(result);
    }
  } catch (error) {
    const activeStatus = gallery.hidden ? status : gallery.querySelector('.message');
    activeStatus.textContent = error.name === 'TimeoutError' ? 'O portal demorou para responder. Tente novamente.' : error.message;
  } finally {
    loading.close();
    trigger.disabled = false;
    if (!gallery.hidden) gallery.querySelector('h2').focus({preventScroll:true});
  }
}
document.querySelectorAll('[data-class]').forEach(control => {
  control.addEventListener('click', () => openGallery(control.dataset.class, control));
});
$('extrasButton').onclick = event => { classView = null; openGallery(null, event.currentTarget); };
