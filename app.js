// Маршруты API и подписи, используемые в интерфейсе.
const routes = [
  ['GET', '/vacancies', 'Обе роли', 'Список вакансий'],
  ['POST', '/vacancies', 'Компания', 'Создать вакансию'],
  ['GET', '/vacancies/{id}', 'Обе роли', 'Карточка вакансии'],
  ['GET', '/vacancies/{id}/applications', 'Обе роли', 'Кандидатуры вакансии'],
  ['GET', '/vacancies/{id}/matches', 'Рекрутер', 'Подбор кандидатов'],
  ['POST', '/vacancies/{id}/applications', 'Рекрутер', 'Предложить кандидата'],
  ['POST', '/vacancies/{id}/close', 'Рекрутер', 'Закрыть вакансию'],
  ['GET', '/vacancies/{id}/applications/export.csv', 'Обе роли', 'Экспорт CSV'],
  ['GET', '/candidates', 'Рекрутер', 'Список кандидатов'],
  ['POST', '/candidates', 'Рекрутер', 'Создать кандидата'],
  ['GET', '/candidates/{id}', 'Обе роли', 'Карточка кандидата'],
  ['GET', '/applications/{id}', 'Обе роли', 'Карточка кандидатуры'],
  ['POST', '/applications/{id}/accept', 'Компания', 'Принять кандидатуру'],
  ['POST', '/applications/{id}/reject', 'Компания', 'Отклонить с причиной'],
  ['POST', '/applications/{id}/confirm-offer', 'Компания', 'Подтвердить офер'],
  ['POST', '/applications/{id}/start', 'Рекрутер', 'Отметить выход'],
  ['GET', '/applications/{id}/history', 'Обе роли', 'История переходов'],
  ['GET', '/applications/{id}/checklist', 'Рекрутер', 'Чек-лист релокации'],
  ['POST', '/applications/{id}/checklist/{itemId}/complete', 'Рекрутер', 'Отметить пункт'],
  ['GET', '/analytics/summary', 'Обе роли', 'Общая сводка'],
  ['GET', '/analytics/vacancies', 'Обе роли', 'Сводка по вакансиям'],
];
const routeRoleClasses = {
  'Обе роли': 'both',
  Рекрутер: 'recruiter',
  Компания: 'company',
};

const labels = {
  open: 'Открыта',
  closed: 'Закрыта',
  proposed: 'Предложен',
  accepted: 'Принят',
  rejected: 'Отклонён',
  offer_confirmed: 'Офер подтверждён',
  started: 'Вышел на работу',
};
const criteriaLabels = { specialization: 'Специализация', experience: 'Опыт', salary: 'Зарплата' };
const pageNames = {
  overview: 'Обзор',
  vacancies: 'Вакансии',
  candidates: 'Кандидаты',
  applications: 'Кандидатуры',
  analytics: 'Аналитика',
  checks: 'Проверки',
  api: 'Все возможности API',
};
const viewStorageKey = 'team13-current-view';

function restoreView() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(viewStorageKey) || '{}');
    const validId = (id) => (Number.isSafeInteger(id) && id > 0 ? id : null);
    const role = saved.role === 'company' ? 'company' : 'recruiter';
    return {
      page: Object.prototype.hasOwnProperty.call(pageNames, saved.page) ? saved.page : 'overview',
      role,
      companyId: validId(saved.companyId) || 1,
      selectedVacancy: validId(saved.selectedVacancy),
      selectedCandidate: validId(saved.selectedCandidate),
      selectedApplication: validId(saved.selectedApplication),
      detailTab: role === 'recruiter' && saved.detailTab === 'checklist' ? 'checklist' : 'history',
      apiRoute:
        Number.isInteger(saved.apiRoute) && saved.apiRoute >= 0 && saved.apiRoute < routes.length
          ? saved.apiRoute
          : 0,
      sidebarCollapsed: saved.sidebarCollapsed === true,
    };
  } catch {
    return {};
  }
}

const savedView = restoreView();
const state = {
  page: savedView.page || 'overview',
  role: savedView.role || 'recruiter',
  companyId: savedView.companyId || 1,
  summary: null,
  vacancies: [],
  candidates: [],
  applications: [],
  vacancyCounts: [],
  selectedVacancy: savedView.selectedVacancy || null,
  selectedCandidate: savedView.selectedCandidate || null,
  selectedApplication: savedView.selectedApplication || null,
  detailTab: savedView.detailTab || 'history',
  matches: [],
  history: [],
  checklist: [],
  journal: [],
  checks: [],
  checkResults: {},
  loading: false,
  form: null,
  search: '',
  filter: 'all',
  apiRoute: savedView.apiRoute || 0,
  sidebarCollapsed: savedView.sidebarCollapsed || false,
  apiResult: null,
  apiDraft: null,
  refreshVersion: 0,
};

// Тег сохраняет обычное поведение шаблонной строки и позволяет форматировать HTML внутри неё.
const html = (parts, ...values) =>
  parts.reduce(
    (result, part, index) => result + part + (index < values.length ? values[index] : ''),
    '',
  );

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character],
  );
const json = (value) => JSON.stringify(value, null, 2);
const money = (value) =>
  value == null ? '—' : `${new Intl.NumberFormat('ru-RU').format(value)} ₽`;
const date = (value) => (value ? new Date(value).toLocaleString('ru-RU') : '—');
const rawBlock = (value) => '<pre class="code">' + escapeHtml(value) + '</pre>';
const badge = (status) => html`
  <span class="badge ${escapeHtml(status)}">${escapeHtml(labels[status] || status)}</span>
`;
const displayError = (error) => error?.message || 'Не удалось выполнить запрос';
const safePath = (path) => /^\/[a-zA-Z0-9_./{}-]+$/.test(path) && !path.includes('..');

// Связь с API и журнал HTTP-запросов.
function toast(message, error = false) {
  const element = $('#toast');
  element.textContent = message;
  element.className = `toast show${error ? ' error' : ''}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (element.className = 'toast'), 4000);
}

function setConnection(online) {
  $('#connection').className = `connection ${online ? '' : 'offline'}`;
  $('#connection').innerHTML = html`
    <span class="status-dot"></span>
    ${online ? 'Сервис подключён' : 'Сервис недоступен'}
  `;
}

function renderJournal() {
  $('#journal-count').textContent = state.journal.length;
  $('#journal-list').innerHTML = state.journal.length
    ? state.journal
        .map(
          (entry) => html`
            <details class="journal-entry">
              <summary>
                <span class="method ${entry.method.toLowerCase()}">${entry.method}</span>
                <span class="path">${escapeHtml(entry.path)}</span>
                <span class="http-status ${entry.status >= 400 ? 'error' : ''}">
                  ${entry.status || '—'}
                </span>
              </summary>
              <div class="journal-entry-body">
                <small class="muted">${escapeHtml(entry.time)} · ${entry.duration} мс</small>
                <h3>Исходный запрос</h3>
                ${rawBlock(entry.request)}
                <h3>Ответ · ${entry.status || 'ошибка'}</h3>
                ${rawBlock(`Content-Type: ${entry.contentType || '—'}\n\n${entry.response}`)}
              </div>
            </details>
          `,
        )
        .join('')
    : '<div class="empty-small">Запросов пока нет.</div>';
}

async function api(method, path, body, options = {}) {
  if (!safePath(path)) throw new Error('Допустим только путь API, начинающийся с /');
  const headers = { 'X-Role': state.role };
  if (state.role === 'company') headers['X-Company-Id'] = String(state.companyId);
  if (body !== undefined && body !== null) headers['Content-Type'] = 'application/json';
  const requestHeaders = Object.entries(headers)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');
  const requestBody = body == null ? '' : `\n\n${typeof body === 'string' ? body : json(body)}`;
  const requestText = `${method} ${path} HTTP/1.1\n${requestHeaders}${requestBody}`;
  const started = performance.now();
  let status = 0;
  let responseText = '';
  let contentType = '';
  try {
    const response = await fetch(`/api${path}`, {
      method,
      headers,
      body:
        body === undefined || body === null
          ? undefined
          : typeof body === 'string'
            ? body
            : JSON.stringify(body),
    });
    status = response.status;
    contentType = response.headers.get('Content-Type') || '';
    responseText = await response.text();
    let data = responseText;
    if (contentType.includes('json')) {
      try {
        data = JSON.parse(responseText);
      } catch {
        /* show original response */
      }
    }
    if (!response.ok && !options.allowError) {
      const error = new Error(typeof data === 'object' ? data.message : responseText);
      error.status = status;
      error.data = data;
      throw error;
    }
    return { status, data, contentType, raw: responseText };
  } catch (error) {
    if (!responseText) responseText = displayError(error);
    throw error;
  } finally {
    state.journal.unshift({
      method,
      path,
      request: requestText,
      response: responseText,
      status,
      contentType,
      duration: Math.round(performance.now() - started),
      time: new Date().toLocaleTimeString('ru-RU'),
    });
    state.journal = state.journal.slice(0, 100);
    renderJournal();
  }
}

async function refresh() {
  const version = ++state.refreshVersion;
  state.loading = true;
  render();
  try {
    const role = state.role;
    const [summary, vacancies, counts, candidates] = await Promise.all([
      api('GET', '/analytics/summary'),
      api('GET', '/vacancies'),
      api('GET', '/analytics/vacancies'),
      role === 'recruiter' ? api('GET', '/candidates') : Promise.resolve({ data: [] }),
    ]);
    if (version !== state.refreshVersion || role !== state.role) return;
    state.summary = summary.data;
    state.vacancies = vacancies.data;
    state.vacancyCounts = counts.data;
    state.candidates = candidates.data;
    const groups = await Promise.all(
      state.vacancies.map((vacancy) =>
        api('GET', `/vacancies/${vacancy.vacancy_id}/applications`)
          .then((result) =>
            result.data.map((application) => ({
              ...application,
              vacancy_id: vacancy.vacancy_id,
              vacancy_title: vacancy.title,
              company_id: vacancy.company_id,
            })),
          )
          .catch(() => []),
      ),
    );
    if (version !== state.refreshVersion) return;
    state.applications = groups.flat();
    setConnection(true);
    if (
      state.selectedVacancy &&
      !state.vacancies.some((v) => v.vacancy_id === state.selectedVacancy)
    ) {
      state.selectedVacancy = null;
    }
  } catch (error) {
    if (version === state.refreshVersion) {
      setConnection(false);
      toast(displayError(error), true);
    }
  } finally {
    if (version === state.refreshVersion) {
      state.loading = false;
      render();
    }
  }
}

// Общие элементы и экраны сайта.
function heading(title, subtitle, actions = '') {
  return html`
    <div class="page-heading">
      <div>
        <span class="eyebrow">TEAM 13 / HR SERVICE</span>
        <h1>${title}</h1>
        <p>${subtitle}</p>
      </div>
      <div class="heading-actions">${actions}</div>
    </div>
  `;
}
function stat(label, value, hint, highlight = false) {
  return html`
    <div class="stat-card ${highlight ? 'highlight' : ''}">
      <div class="label">${label}</div>
      <div class="value">${value ?? '—'}</div>
      <div class="hint">${hint}</div>
    </div>
  `;
}
function empty(title, detail) {
  return html`
    <div class="empty">
      <strong>${title}</strong>
      ${detail}
    </div>
  `;
}
function button(label, action, kind = 'secondary', extra = '') {
  return html`
    <button class="button ${kind}" data-action="${action}" ${extra}>${label}</button>
  `;
}

function renderOverview() {
  const summary = state.summary;
  const applications = summary?.applications || {};
  const recent = state.vacancies.slice(0, 5);
  return (
    heading(
      'Найм в одном окне',
      'Путь от открытой вакансии до выхода кандидата — с ясными статусами и данными.',
      button('Обновить данные', 'refresh'),
    ) +
    html`
      <div class="grid stats-grid">
        ${stat('Открытые вакансии', summary?.vacancies?.open, 'доступны для подбора', true)}
        ${stat('Кандидатуры в работе', (applications.proposed || 0) + (applications.accepted || 0) + (applications.offer_confirmed || 0), 'ожидают следующих шагов')}
        ${stat('Оферы подтверждены', applications.offer_confirmed, 'до выхода на работу')}
        ${stat('Вышли на работу', applications.started, 'завершили путь найма')}
      </div>
      <div class="grid two-column">
        <section class="card">
          <div class="card-header">
            <div>
              <h2>Актуальные вакансии</h2>
              <p class="card-subtitle">Карточки и число кандидатур</p>
            </div>
            <button class="text-button" data-page="vacancies">Все вакансии →</button>
          </div>
          ${
            recent.length
              ? html`
                  <div class="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Вакансия</th>
                          <th>Компания</th>
                          <th>Кандидатур</th>
                          <th>Статус</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${recent
                          .map(
                            (v) => html`
                              <tr class="clickable" data-open-vacancy="${v.vacancy_id}">
                                <td>
                                  <strong>${escapeHtml(v.title)}</strong>
                                  ${escapeHtml(v.specialization)}
                                </td>
                                <td>#${v.company_id}</td>
                                <td>
                                  ${state.vacancyCounts.find((c) => c.vacancy_id === v.vacancy_id)?.application_count ?? 0}
                                </td>
                                <td>${badge(v.status)}</td>
                              </tr>
                            `,
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                `
              : empty('Вакансий пока нет', 'Создайте первую вакансию от роли компании.')
          }
        </section>
        <section class="card">
          <div class="card-header">
            <div>
              <h2>Что умеет сервис</h2>
              <p class="card-subtitle">Ключевые этапы работы</p>
            </div>
          </div>
          <div class="feature-list">
            <div class="feature">
              <span class="feature-icon">⌕</span>
              <div>
                <strong>Подбор по 3 критериям</strong>
                <p>Специализация, опыт и ожидания по зарплате. Каждый балл объясняется.</p>
              </div>
            </div>
            <div class="feature">
              <span class="feature-icon">◇</span>
              <div>
                <strong>Путь кандидатуры</strong>
                <p>Предложение, решение компании, офер и выход на работу.</p>
              </div>
            </div>
            <div class="feature">
              <span class="feature-icon">☑</span>
              <div>
                <strong>Релокация и история</strong>
                <p>Чек-лист, причина отказа и журнал всех переходов.</p>
              </div>
            </div>
            <div class="feature">
              <span class="feature-icon">▥</span>
              <div>
                <strong>Аналитика и экспорт</strong>
                <p>Сводки по статусам и выгрузка кандидатур в CSV.</p>
              </div>
            </div>
          </div>
        </section>
      </div>
    `
  );
}

function renderVacancies() {
  const company = state.role === 'company';
  const list = state.vacancies.filter(
    (v) =>
      (state.filter === 'all' || v.status === state.filter) &&
      `${v.title} ${v.specialization}`.toLowerCase().includes(state.search.toLowerCase()),
  );
  const current = list.find((v) => v.vacancy_id === state.selectedVacancy) || list[0];
  return (
    heading(
      'Вакансии',
      'Требования, кандидаты и движение по каждой позиции.',
      company ? button('+ Создать вакансию', 'new-vacancy') : '',
    ) +
    html`
      <div class="toolbar">
        <input
          class="search"
          id="search"
          placeholder="Поиск по названию или специализации"
          value="${escapeHtml(state.search)}"
          aria-label="Поиск вакансий"
        />
        <select class="filter" id="filter" aria-label="Фильтр статуса">
          <option value="all" ${state.filter === 'all' ? 'selected' : ''}>Все статусы</option>
          <option value="open" ${state.filter === 'open' ? 'selected' : ''}>Открытые</option>
          <option value="closed" ${state.filter === 'closed' ? 'selected' : ''}>Закрытые</option>
        </select>
      </div>
      <div class="grid list-detail">
        <section class="item-list">
          ${
            list.length
              ? list
                  .map(
                    (v) => html`
                      <button
                        class="list-item ${current?.vacancy_id === v.vacancy_id ? 'selected' : ''}"
                        data-open-vacancy="${v.vacancy_id}"
                      >
                        <span>
                          <strong>${escapeHtml(v.title)}</strong>
                          <small>
                            ${escapeHtml(v.specialization)} · Компания #${v.company_id} ·
                            ${state.vacancyCounts.find((c) => c.vacancy_id === v.vacancy_id)?.application_count ?? 0}
                            кандидатур
                          </small>
                        </span>
                        ${badge(v.status)}
                      </button>
                    `,
                  )
                  .join('')
              : empty('Ничего не найдено', 'Попробуйте изменить фильтр или создайте вакансию.')
          }
        </section>
        <section class="card" id="detail">
          ${state.form === 'vacancy' ? vacancyForm() : current ? vacancyDetail(current) : empty('Выберите вакансию', 'Карточка появится здесь.')}
        </section>
      </div>
    `
  );
}

function vacancyForm() {
  return html`
    <div class="card-header">
      <h2>Новая вакансия</h2>
      <button class="text-button" data-action="cancel-form">Закрыть</button>
    </div>
    <form id="vacancy-form" class="form-grid">
      <label class="field wide">
        Название
        <input name="title" required placeholder="Например, Java-разработчик" />
      </label>
      <label class="field">
        Специализация
        <input name="specialization" required placeholder="Java" />
      </label>
      <label class="field">
        Минимальный опыт, лет
        <input name="min_experience_years" type="number" min="0" step="1" required />
      </label>
      <label class="field wide">
        Максимальный бюджет, ₽
        <input name="salary_budget_max" type="number" min="1" step="any" required />
      </label>
      <div class="field wide">
        <div class="form-actions">
          <button class="button" type="submit">Создать вакансию</button>
        </div>
        <div class="form-error" id="form-error"></div>
      </div>
    </form>
  `;
}

function vacancyDetail(vacancy) {
  const apps = state.applications.filter((a) => a.vacancy_id === vacancy.vacancy_id);
  const canMatch = state.role === 'recruiter' && vacancy.status === 'open';
  return html`
    <div class="detail-hero">
      <div>
        <h2>${escapeHtml(vacancy.title)}</h2>
        <p>Вакансия #${vacancy.vacancy_id} · Компания #${vacancy.company_id}</p>
      </div>
      ${badge(vacancy.status)}
    </div>
    <div class="info-grid">
      <div>
        <span>Специализация</span>
        <strong>${escapeHtml(vacancy.specialization)}</strong>
      </div>
      <div>
        <span>Требуемый опыт</span>
        <strong>от ${vacancy.min_experience_years} лет</strong>
      </div>
      <div>
        <span>Бюджет</span>
        <strong>до ${money(vacancy.salary_budget_max)}</strong>
      </div>
      <div>
        <span>Создана</span>
        <strong>${date(vacancy.created_at)}</strong>
      </div>
    </div>
    <div class="form-actions">
      ${canMatch ? button('Подобрать кандидатов', 'matches') + button('Предложить кандидата', 'propose', 'secondary') : ''}
      ${canMatch ? button('Закрыть вакансию', 'close-vacancy', 'ghost') : ''}
      ${button('Скачать CSV', 'export-csv', 'ghost')}
    </div>
    ${
      state.form === 'propose'
        ? html`
            <form id="propose-form" class="form-grid" style="margin-top:16px">
              <label class="field wide">
                Кандидат
                <select name="candidate_id" required>
                  <option value="">Выберите кандидата</option>
                  ${state.candidates
                    .map(
                      (c) => html`
                        <option value="${c.candidate_id}">
                          ${escapeHtml(c.name)} · ${escapeHtml(c.specialization)}
                        </option>
                      `,
                    )
                    .join('')}
                </select>
              </label>
              <div class="field wide">
                <button class="button" type="submit">Отправить компании</button>
                <div class="form-error" id="form-error"></div>
              </div>
            </form>
          `
        : ''
    }
    ${
      canMatch && state.matches.length
        ? html`
            <h3 class="section-title">Подбор кандидатов</h3>
            ${state.matches
              .map(
                (match) => html`
                  <div class="match-card">
                    <div class="match-top">
                      <strong>${escapeHtml(match.name)} · #${match.candidate_id}</strong>
                      <span class="score">${match.total_score} из 3</span>
                    </div>
                    <div class="criteria">
                      ${match.criteria
                        .map(
                          (c) => html`
                            <div class="criterion">
                              <span class="${c.matched ? 'yes' : 'no'}">
                                ${c.matched ? '●' : '○'}
                              </span>
                              <span>
                                <strong>${criteriaLabels[c.criterion] || c.criterion}:</strong>
                                ${escapeHtml(c.explanation)}
                              </span>
                            </div>
                          `,
                        )
                        .join('')}
                    </div>
                  </div>
                `,
              )
              .join('')}
          `
        : ''
    }
    <h3 class="section-title">
      Кандидатуры
      <span class="muted">${apps.length}</span>
    </h3>
    ${
      apps.length
        ? apps
            .map(
              (a) => html`
                <div class="application-card">
                  <div>
                    <strong>
                      ${escapeHtml(a.candidate?.name || `Кандидат #${a.candidate_id}`)}
                    </strong>
                    <small>
                      #${a.application_id} · ${escapeHtml(a.candidate?.specialization || '')}
                    </small>
                  </div>
                  <div class="inline-actions">
                    ${badge(a.status)}
                    <button class="text-button" data-open-application="${a.application_id}">
                      Открыть →
                    </button>
                  </div>
                </div>
              `,
            )
            .join('')
        : empty('Предложений пока нет', 'Рекрутер может предложить кандидата на открытую вакансию.')
    }
  `;
}

function renderCandidates() {
  if (state.role === 'company')
    return (
      heading('Кандидаты', 'Анкеты видны компании после предложения на её вакансию.') +
      empty(
        'Доступ через кандидатуру',
        'Откройте раздел «Кандидатуры» и выберите предложенного кандидата.',
      )
    );
  const list = state.candidates.filter((c) =>
    `${c.name} ${c.specialization}`.toLowerCase().includes(state.search.toLowerCase()),
  );
  const current =
    state.candidates.find((c) => c.candidate_id === state.selectedCandidate) || list[0];
  return (
    heading(
      'Кандидаты',
      'Анкеты с опытом и зарплатными ожиданиями.',
      button('+ Добавить кандидата', 'new-candidate'),
    ) +
    html`
      <div class="toolbar">
        <input
          class="search"
          id="search"
          placeholder="Поиск по имени или специализации"
          value="${escapeHtml(state.search)}"
          aria-label="Поиск кандидатов"
        />
      </div>
      <div class="grid list-detail">
        <section class="item-list">
          ${
            list.length
              ? list
                  .map(
                    (c) => html`
                      <button
                        class="list-item ${current?.candidate_id === c.candidate_id ? 'selected' : ''}"
                        data-open-candidate="${c.candidate_id}"
                      >
                        <span>
                          <strong>${escapeHtml(c.name)}</strong>
                          <small>
                            ${escapeHtml(c.specialization)} · ${c.experience_years} лет опыта
                          </small>
                        </span>
                        <span class="score">#${c.candidate_id}</span>
                      </button>
                    `,
                  )
                  .join('')
              : empty('Кандидатов пока нет', 'Добавьте первую анкету.')
          }
        </section>
        <section class="card">
          ${state.form === 'candidate' ? candidateForm() : current ? candidateDetail(current) : empty('Выберите кандидата', 'Анкета появится здесь.')}
        </section>
      </div>
    `
  );
}

function candidateForm() {
  return html`
    <div class="card-header">
      <h2>Новый кандидат</h2>
      <button class="text-button" data-action="cancel-form">Закрыть</button>
    </div>
    <form id="candidate-form" class="form-grid">
      <label class="field wide">
        Имя
        <input name="name" required placeholder="Имя кандидата" />
      </label>
      <label class="field">
        Специализация
        <input name="specialization" required placeholder="Java" />
      </label>
      <label class="field">
        Опыт, лет
        <input name="experience_years" type="number" min="0" step="1" required />
      </label>
      <label class="field wide">
        Ожидания по зарплате, ₽
        <input name="salary_expectation" type="number" min="1" step="any" required />
      </label>
      <div class="field wide">
        <button class="button" type="submit">Добавить кандидата</button>
        <div class="form-error" id="form-error"></div>
      </div>
    </form>
  `;
}

function candidateDetail(candidate) {
  return html`
    <div class="detail-hero">
      <div>
        <h2>${escapeHtml(candidate.name)}</h2>
        <p>Кандидат #${candidate.candidate_id}</p>
      </div>
      <span class="score">${escapeHtml(candidate.specialization)}</span>
    </div>
    <div class="info-grid">
      <div>
        <span>Специализация</span>
        <strong>${escapeHtml(candidate.specialization)}</strong>
      </div>
      <div>
        <span>Опыт</span>
        <strong>${candidate.experience_years} лет</strong>
      </div>
      <div>
        <span>Ожидания</span>
        <strong>${money(candidate.salary_expectation)}</strong>
      </div>
      <div>
        <span>Добавлен</span>
        <strong>${date(candidate.created_at)}</strong>
      </div>
    </div>
    <h3 class="section-title">Возможности</h3>
    <p class="card-subtitle">
      Откройте вакансию, чтобы сравнить анкету с требованиями и предложить кандидата.
    </p>
    <div class="form-actions">${button('Перейти к вакансиям', 'go-vacancies')}</div>
  `;
}

function renderApplications() {
  const list = state.applications.filter(
    (a) =>
      (state.filter === 'all' || a.status === state.filter) &&
      `${a.candidate?.name || ''} ${a.vacancy_title}`
        .toLowerCase()
        .includes(state.search.toLowerCase()),
  );
  const current = list.find((a) => a.application_id === state.selectedApplication) || list[0];
  return (
    heading('Кандидатуры', 'Все решения и этапы по предложенным кандидатам.') +
    html`
      <div class="toolbar">
        <input
          class="search"
          id="search"
          placeholder="Поиск по кандидату или вакансии"
          value="${escapeHtml(state.search)}"
          aria-label="Поиск кандидатур"
        />
        <select class="filter" id="filter" aria-label="Фильтр статуса">
          <option value="all">Все статусы</option>
          ${Object.entries(labels)
            .filter(([key]) => !['open', 'closed'].includes(key))
            .map(
              ([key, value]) => html`
                <option value="${key}" ${state.filter === key ? 'selected' : ''}>${value}</option>
              `,
            )
            .join('')}
        </select>
      </div>
      <div class="grid list-detail">
        <section class="item-list">
          ${
            list.length
              ? list
                  .map(
                    (a) => html`
                      <button
                        class="list-item ${current?.application_id === a.application_id ? 'selected' : ''}"
                        data-open-application="${a.application_id}"
                      >
                        <span>
                          <strong>
                            ${escapeHtml(a.candidate?.name || `Кандидат #${a.candidate_id}`)}
                          </strong>
                          <small>${escapeHtml(a.vacancy_title)} · #${a.application_id}</small>
                        </span>
                        ${badge(a.status)}
                      </button>
                    `,
                  )
                  .join('')
              : empty(
                  'Кандидатур пока нет',
                  'Предложения появятся после отправки кандидата на вакансию.',
                )
          }
        </section>
        <section class="card">
          ${current ? applicationDetail(current) : empty('Выберите кандидатуру', 'История и дальнейшие действия появятся здесь.')}
        </section>
      </div>
    `
  );
}

function applicationDetail(application) {
  const company = state.role === 'company';
  const actions = [];
  if (company && application.status === 'proposed') {
    actions.push(button('Принять', 'accept', '', `data-id="${application.application_id}"`));
    actions.push(
      button('Отклонить', 'reject', 'secondary', `data-id="${application.application_id}"`),
    );
  }
  if (company && application.status === 'accepted') {
    actions.push(
      button('Подтвердить офер', 'confirm-offer', '', `data-id="${application.application_id}"`),
    );
  }
  if (!company && application.status === 'offer_confirmed') {
    actions.push(button('Отметить выход', 'start', '', `data-id="${application.application_id}"`));
  }
  const history = state.selectedApplication === application.application_id ? state.history : [];
  const checklist = state.selectedApplication === application.application_id ? state.checklist : [];
  const completed = checklist.filter((item) => item.completed).length;
  return html`
    <div class="detail-hero">
      <div>
        <h2>
          ${escapeHtml(application.candidate?.name || `Кандидат #${application.candidate_id}`)}
        </h2>
        <p>${escapeHtml(application.vacancy_title)} · Кандидатура #${application.application_id}</p>
      </div>
      ${badge(application.status)}
    </div>
    <div class="info-grid">
      <div>
        <span>Вакансия</span>
        <strong>#${application.vacancy_id}</strong>
      </div>
      <div>
        <span>Кандидат</span>
        <strong>#${application.candidate_id}</strong>
      </div>
      <div>
        <span>Специализация</span>
        <strong>${escapeHtml(application.candidate?.specialization || '—')}</strong>
      </div>
      <div>
        <span>Зарплатные ожидания</span>
        <strong>${money(application.candidate?.salary_expectation)}</strong>
      </div>
    </div>
    <div class="form-actions">
      ${actions.join('')}${button('Исходная анкета', 'view-candidate', 'ghost', `data-id="${application.candidate_id}"`)}
    </div>
    ${
      state.form === 'reject'
        ? html`
            <form id="reject-form" style="margin-top:16px">
              <label class="field">
                Причина отказа
                <textarea
                  name="reason"
                  required
                  placeholder="Укажите причину для истории кандидатуры"
                ></textarea>
              </label>
              <input type="hidden" name="application_id" value="${application.application_id}" />
              <div class="form-actions">
                <button type="submit" class="button danger">Подтвердить отказ</button>
                ${button('Отмена', 'cancel-form', 'secondary')}
              </div>
              <div class="form-error" id="form-error"></div>
            </form>
          `
        : ''
    }
    <div class="tabs">
      <button
        class="tab ${state.detailTab !== 'checklist' ? 'active' : ''}"
        data-action="history-tab"
      >
        История
      </button>
      ${
        !company
          ? html`
              <button
                class="tab ${state.detailTab === 'checklist' ? 'active' : ''}"
                data-action="checklist-tab"
              >
                Релокация
              </button>
            `
          : ''
      }
    </div>
    ${
      state.detailTab === 'checklist' && !company
        ? html`
            <div class="card-subtitle">Выполнено ${completed} из ${checklist.length}</div>
            <div class="progress-track">
              <div
                class="progress-fill"
                style="width:${checklist.length ? (completed / checklist.length) * 100 : 0}%"
              ></div>
            </div>
            ${
              checklist.length
                ? checklist
                    .map(
                      (item) => html`
                        <div class="checklist-item">
                          <div>
                            <strong>
                              ${item.completed ? '✓ ' : '○ '}${escapeHtml(item.item_name)}
                            </strong>
                            <small>
                              ${item.completed ? `Выполнено ${date(item.completed_at)}` : 'Ожидает выполнения'}
                            </small>
                          </div>
                          ${item.completed ? '' : button('Отметить', 'complete-item', 'secondary small', `data-id="${item.item_id}"`)}
                        </div>
                      `,
                    )
                    .join('')
                : empty('Чек-лист пока пуст', 'Он появится после подтверждения офера.')
            }
          `
        : history.length
          ? history
              .map(
                (item) => html`
                  <div class="timeline-item">
                    <span class="timeline-dot"></span>
                    <div>
                      <strong>${escapeHtml(labels[item.to_status] || item.to_status)}</strong>
                      <small>
                        ${date(item.created_at)} ·
                        ${item.actor_role === 'recruiter' ? 'Рекрутер' : `Компания #${item.actor_company_id}`}${item.reason ? ` · Причина: ${escapeHtml(item.reason)}` : ''}
                      </small>
                    </div>
                  </div>
                `,
              )
              .join('')
          : empty('История загружается', 'Выберите кандидатуру, чтобы увидеть переходы.')
    }
  `;
}

function renderAnalytics() {
  const summary = state.summary;
  const applications = summary?.applications || {};
  const rows = Object.entries(applications);
  const max = Math.max(1, ...rows.map(([, value]) => value));
  return (
    heading(
      'Аналитика',
      'Состояние найма в числах. Данные доступны только в рамках выбранной роли.',
      button('Обновить данные', 'refresh'),
    ) +
    html`
      <div class="grid stats-grid">
        ${stat('Открыто', summary?.vacancies?.open, 'вакансий', true)}${stat('Закрыто', summary?.vacancies?.closed, 'вакансий')}
        ${stat(
          'Всего кандидатур',
          rows.reduce((sum, [, value]) => sum + value, 0),
          'по всем статусам',
        )}
        ${stat('Вышли', applications.started, 'на работу')}
      </div>
      <div class="grid two-column">
        <section class="card">
          <div class="card-header"><h2>Воронка кандидатур</h2></div>
          ${rows
            .map(
              ([key, value]) => html`
                <div class="bar-row">
                  <span>${labels[key] || key}</span>
                  <div class="bar"><i style="width:${(value / max) * 100}%"></i></div>
                  <strong>${value}</strong>
                </div>
              `,
            )
            .join('')}
        </section>
        <section class="card">
          <div class="card-header"><h2>Кандидатуры по вакансиям</h2></div>
          ${
            state.vacancyCounts.length
              ? state.vacancyCounts
                  .map(
                    (row) => html`
                      <div class="application-card analytics-vacancy">
                        <div>
                          <strong>
                            ${escapeHtml(state.vacancies.find((v) => v.vacancy_id === row.vacancy_id)?.title || `Вакансия #${row.vacancy_id}`)}
                          </strong>
                          <small>#${row.vacancy_id}</small>
                        </div>
                        <span class="score" title="Кандидатур: ${row.application_count}">
                          ${row.application_count}
                        </span>
                      </div>
                    `,
                  )
                  .join('')
              : empty('Нет данных', 'Вакансии появятся здесь после создания.')
          }
        </section>
      </div>
    `
  );
}

// Проверки из интерфейса: готовые сценарии и сохранённые пользователем.
const presetChecks = [
  {
    name: 'Сводка доступна',
    method: 'GET',
    path: '/analytics/summary',
    expected: 200,
    field: 'vacancies.open',
  },
  { name: 'Список вакансий доступен', method: 'GET', path: '/vacancies', expected: 200 },
  {
    name: 'Сводка по вакансиям доступна',
    method: 'GET',
    path: '/analytics/vacancies',
    expected: 200,
  },
  {
    name: 'Неизвестная вакансия',
    method: 'GET',
    path: '/vacancies/999999999',
    expected: 404,
    field: 'error',
    equals: 'NOT_FOUND',
  },
  {
    name: 'Список кандидатов доступен рекрутеру',
    method: 'GET',
    path: '/candidates',
    expected: 200,
    role: 'recruiter',
  },
];

function activePresetChecks() {
  const checks = [...presetChecks];
  const vacancy = state.vacancies[0];
  const openVacancy = state.vacancies.find((item) => item.status === 'open');
  const application = state.applications[0];
  if (vacancy) {
    checks.push({
      name: 'Карточка вакансии',
      method: 'GET',
      path: `/vacancies/${vacancy.vacancy_id}`,
      expected: 200,
      field: 'vacancy_id',
      equals: String(vacancy.vacancy_id),
    });
    checks.push({
      name: 'Список кандидатур вакансии',
      method: 'GET',
      path: `/vacancies/${vacancy.vacancy_id}/applications`,
      expected: 200,
    });
    checks.push({
      name: 'CSV-экспорт',
      method: 'GET',
      path: `/vacancies/${vacancy.vacancy_id}/applications/export.csv`,
      expected: 200,
    });
  }
  if (openVacancy) {
    checks.push({
      name: 'Подбор кандидатов',
      method: 'GET',
      path: `/vacancies/${openVacancy.vacancy_id}/matches`,
      expected: 200,
      role: 'recruiter',
    });
  }
  if (application) {
    checks.push({
      name: 'Карточка кандидатуры',
      method: 'GET',
      path: `/applications/${application.application_id}`,
      expected: 200,
      field: 'application_id',
      equals: String(application.application_id),
    });
    checks.push({
      name: 'История кандидатуры',
      method: 'GET',
      path: `/applications/${application.application_id}/history`,
      expected: 200,
    });
    checks.push({
      name: 'Чек-лист релокации',
      method: 'GET',
      path: `/applications/${application.application_id}/checklist`,
      expected: 200,
      role: 'recruiter',
    });
  }
  return checks;
}

function renderChecks() {
  const checks = activePresetChecks().map((check, index) => ({
    check,
    id: `preset-${index}`,
  }));
  const availableChecks = checks.filter(({ check }) => !check.role || check.role === state.role);
  const unavailableChecks = checks.filter(({ check }) => check.role && check.role !== state.role);

  return (
    heading(
      'Проверки сервиса',
      'Запускайте готовые сценарии или задавайте собственный ожидаемый результат.',
      button('Запустить готовые', 'run-presets'),
    ) +
    html`
      <div class="grid two-column checks-layout">
        <section class="card">
          <div class="card-header">
            <div>
              <h2>Готовые проверки</h2>
              <p class="card-subtitle">Без изменения данных</p>
            </div>
          </div>
          ${availableChecks.map(({ check, id }) => checkRow(check, id)).join('')}
          ${
            unavailableChecks.length
              ? html`
                  <div class="unavailable-checks">
                    <h3>Недоступные проверки</h3>
                    <p>Для них нужна другая роль. Переключите её вверху страницы.</p>
                    ${unavailableChecks.map(({ check, id }) => checkRow(check, id)).join('')}
                  </div>
                `
              : ''
          }
        </section>
        <section class="card">
          <div class="card-header">
            <div>
              <h2>Своя проверка</h2>
              <p class="card-subtitle">Запрос, код ответа и необязательное поле JSON</p>
            </div>
          </div>
          <form id="check-form" class="form-grid">
            <label class="field wide">
              Название
              <input name="name" required placeholder="Например, проверка вакансии" />
            </label>
            <label class="field">
              Метод
              <select name="method">
                <option>GET</option>
                <option>POST</option>
              </select>
            </label>
            <label class="field">
              Ожидаемый HTTP-код
              <input name="expected" type="number" min="100" max="599" required value="200" />
            </label>
            <label class="field wide">
              Путь API
              <input name="path" required placeholder="/vacancies/1" />
            </label>
            <label class="field wide">
              Тело запроса JSON (для POST)
              <textarea name="body" placeholder='{"candidate_id":1}'></textarea>
            </label>
            <label class="field">
              Поле ответа (необязательно)
              <input name="field" placeholder="status" />
            </label>
            <label class="field">
              Ожидаемое значение (необязательно)
              <input name="equals" placeholder="open" />
            </label>
            <div class="field wide">
              <button class="button" type="submit">Сохранить проверку</button>
              <div class="form-error" id="form-error"></div>
            </div>
          </form>
        </section>
      </div>
      <section class="card" style="margin-top:17px">
        <div class="card-header">
          <h2>Мои проверки</h2>
          ${state.checks.length ? button('Запустить все', 'run-custom', 'secondary') : ''}
        </div>
        ${state.checks.length ? state.checks.map((check, index) => checkRow(check, `custom-${index}`, true)).join('') : empty('Проверок пока нет', 'Сохраните свой сценарий в форме выше.')}
      </section>
    `
  );
}

function checkRow(check, id, removable = false) {
  const result = state.checkResults[id];
  const disabled = check.role && check.role !== state.role;
  return html`
    <div class="check-row ${disabled ? 'is-unavailable' : ''}">
      <div>
        <strong>${escapeHtml(check.name)}</strong>
        <p>
          <span class="method ${check.method.toLowerCase()}">${check.method}</span>
          ${escapeHtml(check.path)} · ожидание
          ${check.expected}${check.field ? ` · ${escapeHtml(check.field)}` : ''}
        </p>
      </div>
      <div class="inline-actions">
        <span class="check-result ${result ? (result.pass ? 'pass' : 'fail') : 'pending'}">
          ${disabled ? `Нужна роль: ${check.role === 'recruiter' ? 'рекрутер' : 'компания'}` : result ? (result.pass ? '✓ Пройдено' : `✕ ${escapeHtml(result.message)}`) : 'Не запускалась'}
        </span>
        <button class="text-button" data-run-check="${id}" ${disabled ? 'disabled' : ''}>
          Запустить
        </button>
        ${
          removable
            ? html`
                <button class="text-button" data-remove-check="${id}" aria-label="Удалить проверку">
                  ×
                </button>
              `
            : ''
        }
      </div>
      ${
        result
          ? html`
              <details class="check-details ${result.pass ? 'is-pass' : 'is-fail'}">
                <summary>
                  <span>Подробности проверки</span>
                  <span class="check-details-status">
                    ${result.status ? `HTTP ${result.status}` : 'Ошибка запроса'}
                  </span>
                </summary>
                <div class="check-details-body">
                  <div class="check-details-meta">
                    <div>
                      <span>Ожидалось</span>
                      <strong>HTTP ${check.expected}</strong>
                    </div>
                    <div>
                      <span>Получено</span>
                      <strong>${result.status ? `HTTP ${result.status}` : 'Нет ответа'}</strong>
                    </div>
                    ${
                      check.field
                        ? html`
                            <div>
                              <span>Поле ${escapeHtml(check.field)}</span>
                              <strong>${escapeHtml(result.fieldValue || 'нет данных')}</strong>
                            </div>
                          `
                        : ''
                    }
                    ${
                      check.equals !== undefined && check.equals !== ''
                        ? html`
                            <div>
                              <span>Ожидаемое значение</span>
                              <strong>${escapeHtml(check.equals)}</strong>
                            </div>
                          `
                        : ''
                    }
                  </div>
                  <h4>Ответ сервиса</h4>
                  ${rawBlock(formatCheckResponse(result))}
                </div>
              </details>
            `
          : ''
      }
    </div>
  `;
}

function formatCheckResponse(result) {
  const response = result.raw || 'Ответ пуст';
  if (!result.contentType?.toLowerCase().includes('json')) return response;
  try {
    return json(JSON.parse(response));
  } catch {
    return response;
  }
}

function apiPathParameters(path) {
  return [...new Set([...path.matchAll(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g)].map((match) => match[1]))];
}

function apiTemplateMarkup(template) {
  let markup = '';
  let position = 0;
  for (const match of template.matchAll(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g)) {
    markup += escapeHtml(template.slice(position, match.index));
    markup += `<span class="api-template-variable" data-api-template-param="${escapeHtml(match[1])}">${escapeHtml(match[0])}</span>`;
    position = match.index + match[0].length;
  }
  return markup + escapeHtml(template.slice(position));
}

function apiParameterLabel(path, parameter) {
  if (parameter === 'itemId') return 'ID пункта';
  if (path.startsWith('/vacancies/')) return 'ID вакансии';
  if (path.startsWith('/candidates/')) return 'ID кандидата';
  return 'ID кандидатуры';
}

function apiParameterDefault(path, parameter) {
  if (parameter === 'itemId') return state.checklist[0]?.item_id || 1;
  if (path.startsWith('/vacancies/')) {
    return state.selectedVacancy || state.vacancies[0]?.vacancy_id || 1;
  }
  if (path.startsWith('/candidates/')) {
    return state.selectedCandidate || state.candidates[0]?.candidate_id || 1;
  }
  return state.selectedApplication || state.applications[0]?.application_id || 1;
}

function fillApiPath(template, parameters) {
  return template.replace(
    /\{([a-zA-Z][a-zA-Z0-9]*)\}/g,
    (placeholder, name) => parameters[name] || placeholder,
  );
}

function readApiPathParameters(template, path) {
  const expected = template.split('/');
  const actual = path.split('/');
  if (expected.length !== actual.length) return null;

  const parameters = {};
  for (let index = 0; index < expected.length; index++) {
    const variable = expected[index].match(/^\{([a-zA-Z][a-zA-Z0-9]*)\}$/);
    if (variable) {
      if (!/^\d*$/.test(actual[index])) return null;
      parameters[variable[1]] = actual[index];
    } else if (expected[index] !== actual[index]) {
      return null;
    }
  }
  return parameters;
}

function apiBodyExample(method, path) {
  if (method !== 'POST') return '';
  const examples = {
    '/vacancies': {
      title: 'Java-разработчик',
      specialization: 'Java',
      min_experience_years: 3,
      salary_budget_max: 200000,
    },
    '/candidates': {
      name: 'Иван',
      specialization: 'Java',
      experience_years: 4,
      salary_expectation: 180000,
    },
    '/vacancies/{id}/applications': {
      candidate_id: state.selectedCandidate || state.candidates[0]?.candidate_id || 1,
    },
    '/applications/{id}/reject': { reason: 'Недостаточный опыт' },
  };
  return examples[path] ? json(examples[path]) : '';
}

function apiBodyField(body) {
  return `<textarea name="body" placeholder="Для этого маршрута тело не требуется">${escapeHtml(body)}</textarea>`;
}

function apiBodyHint(path) {
  const hints = {
    '/vacancies': 'Измените данные вакансии в примере перед отправкой.',
    '/candidates': 'Измените данные кандидата в примере перед отправкой.',
    '/vacancies/{id}/applications': 'Укажите ID нужного кандидата в candidate_id.',
    '/applications/{id}/reject': 'Укажите причину отказа в reason.',
  };
  return hints[path] || '';
}

function apiFormValues(route) {
  if (state.apiDraft?.routeIndex === state.apiRoute) {
    return state.apiDraft;
  }
  const parameters = Object.fromEntries(
    apiPathParameters(route[1]).map((name) => [name, apiParameterDefault(route[1], name)]),
  );
  return {
    path: fillApiPath(route[1], parameters),
    body: apiBodyExample(route[0], route[1]),
    parameters,
  };
}

function saveApiDraft(form) {
  state.apiDraft = {
    routeIndex: state.apiRoute,
    path: form.elements.path.value,
    body: form.elements.body?.value || '',
    parameters: Object.fromEntries(
      [...form.querySelectorAll('[data-api-param]')].map((input) => [
        input.dataset.apiParam,
        input.value,
      ]),
    ),
  };
}

function renderApi() {
  const route = routes[state.apiRoute];
  const parameters = apiPathParameters(route[1]);
  const formValues = apiFormValues(route);
  const bodyHint = route[0] === 'POST' ? apiBodyHint(route[1]) : '';
  const roleAllowed =
    route[2] === 'Обе роли' ||
    (route[2] === 'Рекрутер' && state.role === 'recruiter') ||
    (route[2] === 'Компания' && state.role === 'company');
  return (
    heading(
      'Все возможности API',
      '21 маршрут сервиса. Отправляйте запросы и изучайте исходные ответы в журнале.',
      button('Открыть журнал', 'open-journal'),
    ) +
    html`
      <div class="grid two-columns">
        <section class="card">
          <div class="card-header"><h2>Маршруты</h2></div>
          ${routes
            .map(
              ([method, path, role, description], index) => html`
                <div class="api-row">
                  <span class="method ${method.toLowerCase()}">${method}</span>
                  <div class="api-description">
                    <strong>${escapeHtml(path)}</strong>
                    <small>${escapeHtml(description)}</small>
                  </div>
                  <span class="route-role ${routeRoleClasses[role]}">${escapeHtml(role)}</span>
                  <button class="text-button" data-api-route="${index}">Открыть →</button>
                </div>
              `,
            )
            .join('')}
        </section>
        <section class="card">
          <div class="card-header">
            <div>
              <h2>Отправить запрос</h2>
              <p class="card-subtitle">Выбран: ${escapeHtml(route[3])}</p>
            </div>
          </div>
          ${
            roleAllowed
              ? ''
              : html`
                  <p class="api-role-warning">
                    Для этого маршрута нужна роль «${escapeHtml(route[2])}». Переключите роль в
                    верхней панели.
                  </p>
                `
          }
          <form id="api-form" class="form-grid">
            <div class="field api-static-field">
              <strong>Метод</strong>
              <div class="api-static-value">${route[0]}</div>
            </div>
            <div class="field api-static-field">
              <strong>Роль запроса</strong>
              <div class="api-static-value">
                ${state.role === 'recruiter' ? 'Рекрутер' : `Компания #${state.companyId}`}
              </div>
            </div>
            <div class="api-path-row ${parameters.length ? 'has-parameters' : ''}">
              ${
                parameters.length
                  ? html`
                      <div class="field api-static-field api-route-template">
                        <strong>Шаблон маршрута</strong>
                        <div class="api-static-value" title="${escapeHtml(route[1])}">
                          ${apiTemplateMarkup(route[1])}
                        </div>
                      </div>
                      <div class="api-parameter-fields">
                        ${parameters
                          .map(
                            (name) => html`
                              <label class="field">
                                ${apiParameterLabel(route[1], name)}
                                <input
                                  name="pathParam_${name}"
                                  data-api-param="${name}"
                                  type="number"
                                  min="1"
                                  step="1"
                                  value="${escapeHtml(formValues.parameters[name])}"
                                  required
                                />
                              </label>
                            `,
                          )
                          .join('')}
                      </div>
                    `
                  : ''
              }
              <label class="field api-path-control">
                Путь API
                <input name="path" value="${escapeHtml(formValues.path)}" required />
              </label>
              ${
                parameters.length
                  ? html`
                      <small class="api-path-hint" data-api-path-hint></small>
                    `
                  : ''
              }
            </div>
            ${
              route[0] === 'POST'
                ? html`
                    <label class="field wide">
                      Тело запроса JSON
                      ${
                        bodyHint
                          ? html`
                              <small class="api-body-hint">${bodyHint}</small>
                            `
                          : ''
                      }
                      ${apiBodyField(formValues.body)}
                    </label>
                  `
                : ''
            }
            <div class="field wide">
              <button class="button" type="submit">Отправить запрос</button>
              <div class="form-error" id="form-error"></div>
            </div>
          </form>
          ${
            state.apiResult
              ? html`
                  <h3 class="section-title">Ответ · HTTP ${state.apiResult.status}</h3>
                  ${rawBlock(state.apiResult.raw)}
                `
              : ''
          }
        </section>
      </div>
    `
  );
}

function saveView() {
  try {
    sessionStorage.setItem(
      viewStorageKey,
      JSON.stringify({
        page: state.page,
        role: state.role,
        companyId: state.companyId,
        selectedVacancy: state.selectedVacancy,
        selectedCandidate: state.selectedCandidate,
        selectedApplication: state.selectedApplication,
        detailTab: state.detailTab,
        apiRoute: state.apiRoute,
        sidebarCollapsed: state.sidebarCollapsed,
      }),
    );
  } catch {
    // Сайт продолжает работать, если хранилище браузера недоступно.
  }
}

function updateSidebar() {
  $('.shell').classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  const toggle = $('#sidebar-toggle');
  const action = state.sidebarCollapsed ? 'Развернуть' : 'Свернуть';
  toggle.setAttribute('aria-label', `${action} боковую панель`);
  toggle.setAttribute('aria-pressed', String(state.sidebarCollapsed));
  toggle.title = `${action} панель (Ctrl/⌘ + B)`;
}

function toggleSidebar() {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  updateSidebar();
  saveView();
}

function render() {
  updateSidebar();
  document
    .querySelectorAll('.nav-item')
    .forEach((item) => item.classList.toggle('active', item.dataset.page === state.page));
  $('#breadcrumb').textContent = pageNames[state.page];
  $('#company-control').classList.toggle('visible', state.role === 'company');
  const renderers = {
    overview: renderOverview,
    vacancies: renderVacancies,
    candidates: renderCandidates,
    applications: renderApplications,
    analytics: renderAnalytics,
    checks: renderChecks,
    api: renderApi,
  };
  $('#main').innerHTML = renderers[state.page]();
  saveView();
}

// Выбор карточек и действия пользователя.
async function selectVacancy(id) {
  state.selectedVacancy = Number(id);
  state.form = null;
  state.matches = [];
  state.page = 'vacancies';
  render();
  try {
    await api('GET', `/vacancies/${id}`);
  } catch (error) {
    toast(displayError(error), true);
  }
}

async function selectCandidate(id) {
  state.selectedCandidate = Number(id);
  state.form = null;
  state.page = 'candidates';
  render();
  try {
    await api('GET', `/candidates/${id}`);
  } catch (error) {
    toast(displayError(error), true);
  }
}

async function selectApplication(id, detailTab = 'history') {
  state.selectedApplication = Number(id);
  state.detailTab = detailTab;
  state.form = null;
  state.page = 'applications';
  state.history = [];
  state.checklist = [];
  render();
  try {
    const requests = [api('GET', `/applications/${id}`), api('GET', `/applications/${id}/history`)];
    if (state.role === 'recruiter') requests.push(api('GET', `/applications/${id}/checklist`));
    const results = await Promise.all(requests);
    if (state.selectedApplication !== Number(id)) return;
    state.history = results[1].data;
    state.checklist = results[2]?.data || [];
    render();
  } catch (error) {
    toast(displayError(error), true);
  }
}

async function runCheck(check, id) {
  try {
    const result = await api(check.method, check.path, check.body || undefined, {
      allowError: true,
    });
    let actual = result.data;
    if (check.field) {
      actual = check.field.split('.').reduce((value, key) => value?.[key], actual);
    }
    const pass =
      result.status === Number(check.expected) &&
      (!check.field || actual !== undefined) &&
      (check.equals === undefined ||
        check.equals === '' ||
        String(actual) === String(check.equals));
    state.checkResults[id] = {
      pass,
      status: result.status,
      raw: result.raw,
      contentType: result.contentType,
      fieldValue: check.field ? (actual === undefined ? 'нет поля' : JSON.stringify(actual)) : null,
      message: pass
        ? ''
        : `HTTP ${result.status}${check.field ? `, ${check.field}=${actual === undefined ? 'нет поля' : JSON.stringify(actual)}` : ''}`,
    };
  } catch (error) {
    state.checkResults[id] = {
      pass: false,
      status: error.status || 0,
      raw: displayError(error),
      message: displayError(error),
    };
  }
  render();
}

function saveChecks() {
  localStorage.setItem('team13-custom-checks', JSON.stringify(state.checks));
}

async function mutation(method, path, body, message) {
  try {
    const result = await api(method, path, body);
    const activeTab = state.detailTab;
    if (path === '/vacancies' && result.data?.vacancy_id) {
      state.selectedVacancy = result.data.vacancy_id;
    }
    if (path === '/candidates' && result.data?.candidate_id) {
      state.selectedCandidate = result.data.candidate_id;
    }
    state.form = null;
    toast(message);
    await refresh();
    if (state.page === 'applications' && state.selectedApplication) {
      await selectApplication(state.selectedApplication, activeTab);
    }
  } catch (error) {
    const field = $('#form-error');
    if (field) field.textContent = displayError(error);
    toast(displayError(error), true);
  }
}

document.addEventListener('click', async (event) => {
  if (event.target.closest('#sidebar-toggle')) {
    toggleSidebar();
    return;
  }
  const page = event.target.closest('[data-page]');
  if (page) {
    state.page = page.dataset.page;
    state.form = null;
    state.search = '';
    state.filter = 'all';
    render();
    if (state.page === 'applications' && state.applications.length) {
      const selected =
        state.applications.find(
          (application) => application.application_id === state.selectedApplication,
        ) || state.applications[0];
      await selectApplication(selected.application_id, state.detailTab);
    }
    return;
  }
  const vacancy = event.target.closest('[data-open-vacancy]');
  if (vacancy) return selectVacancy(vacancy.dataset.openVacancy);
  const candidate = event.target.closest('[data-open-candidate]');
  if (candidate) return selectCandidate(candidate.dataset.openCandidate);
  const application = event.target.closest('[data-open-application]');
  if (application) return selectApplication(application.dataset.openApplication);
  const check = event.target.closest('[data-run-check]');
  if (check) {
    const [type, index] = check.dataset.runCheck.split('-');
    return runCheck(
      type === 'preset' ? activePresetChecks()[Number(index)] : state.checks[Number(index)],
      check.dataset.runCheck,
    );
  }
  const remove = event.target.closest('[data-remove-check]');
  if (remove) {
    state.checks.splice(Number(remove.dataset.removeCheck.split('-')[1]), 1);
    state.checkResults = {};
    saveChecks();
    render();
    return;
  }
  const apiRoute = event.target.closest('[data-api-route]');
  if (apiRoute) {
    state.apiRoute = Number(apiRoute.dataset.apiRoute);
    state.apiResult = null;
    state.apiDraft = null;
    render();
    return;
  }
  const action = event.target.closest('[data-action]');
  if (!action) return;
  const visibleApplications = state.applications.filter(
    (application) =>
      (state.filter === 'all' || application.status === state.filter) &&
      `${application.candidate?.name || ''} ${application.vacancy_title}`
        .toLowerCase()
        .includes(state.search.toLowerCase()),
  );
  const id =
    visibleApplications.find(
      (application) => application.application_id === state.selectedApplication,
    )?.application_id || visibleApplications[0]?.application_id;
  const visibleVacancies = state.vacancies.filter(
    (vacancy) =>
      (state.filter === 'all' || vacancy.status === state.filter) &&
      `${vacancy.title} ${vacancy.specialization}`
        .toLowerCase()
        .includes(state.search.toLowerCase()),
  );
  const currentVacancyId =
    visibleVacancies.find((vacancy) => vacancy.vacancy_id === state.selectedVacancy)?.vacancy_id ||
    visibleVacancies[0]?.vacancy_id;
  switch (action.dataset.action) {
    case 'refresh':
      await refresh();
      break;
    case 'new-vacancy':
      state.form = 'vacancy';
      render();
      break;
    case 'new-candidate':
      state.form = 'candidate';
      render();
      break;
    case 'cancel-form':
      state.form = null;
      render();
      break;
    case 'propose':
      state.form = 'propose';
      render();
      break;
    case 'matches': {
      const vacancyId = currentVacancyId;
      try {
        state.matches = (await api('GET', `/vacancies/${vacancyId}/matches`)).data;
        render();
        if (!state.matches.length) toast('Подходящих кандидатов пока нет');
      } catch (error) {
        toast(displayError(error), true);
      }
      break;
    }
    case 'close-vacancy': {
      const vacancyId = currentVacancyId;
      if (confirm('Закрыть эту вакансию? Для закрытия нужен вышедший кандидат.')) {
        await mutation('POST', `/vacancies/${vacancyId}/close`, undefined, 'Вакансия закрыта');
      }
      break;
    }
    case 'export-csv': {
      const vacancyId = currentVacancyId;
      try {
        const result = await api('GET', `/vacancies/${vacancyId}/applications/export.csv`);
        const url = URL.createObjectURL(new Blob([result.raw], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `vacancy-${vacancyId}-applications.csv`;
        link.click();
        URL.revokeObjectURL(url);
        toast('CSV-файл скачан');
      } catch (error) {
        toast(displayError(error), true);
      }
      break;
    }
    case 'accept':
      await mutation('POST', `/applications/${id}/accept`, undefined, 'Кандидатура принята');
      break;
    case 'reject':
      state.form = 'reject';
      render();
      break;
    case 'confirm-offer':
      await mutation('POST', `/applications/${id}/confirm-offer`, undefined, 'Офер подтверждён');
      break;
    case 'start':
      await mutation('POST', `/applications/${id}/start`, undefined, 'Выход отмечен');
      break;
    case 'view-candidate': {
      const candidateId = Number(action.dataset.id);
      try {
        const result = await api('GET', `/candidates/${candidateId}`);
        state.apiResult = result;
        state.apiRoute = 10;
        state.apiDraft = null;
        state.page = 'api';
        render();
      } catch (error) {
        toast(displayError(error), true);
      }
      break;
    }
    case 'complete-item':
      await mutation(
        'POST',
        `/applications/${id}/checklist/${action.dataset.id}/complete`,
        undefined,
        'Пункт чек-листа отмечен',
      );
      break;
    case 'history-tab':
      state.detailTab = 'history';
      render();
      break;
    case 'checklist-tab':
      state.detailTab = 'checklist';
      render();
      break;
    case 'go-vacancies':
      state.page = 'vacancies';
      render();
      break;
    case 'run-presets':
      const checks = activePresetChecks();
      for (let index = 0; index < checks.length; index++) {
        if (!checks[index].role || checks[index].role === state.role) {
          await runCheck(checks[index], `preset-${index}`);
        }
      }
      toast('Готовые проверки завершены');
      break;
    case 'run-custom':
      for (let index = 0; index < state.checks.length; index++) {
        await runCheck(state.checks[index], `custom-${index}`);
      }
      toast('Пользовательские проверки завершены');
      break;
    case 'open-journal':
      $('#journal').classList.add('open');
      break;
  }
});

document.addEventListener('keydown', (event) => {
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.repeat &&
    (event.code === 'KeyB' || event.key?.toLowerCase() === 'b')
  ) {
    event.preventDefault();
    toggleSidebar();
  }
});

document.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const values = Object.fromEntries(new FormData(form));
  if (form.id === 'vacancy-form') {
    await mutation(
      'POST',
      '/vacancies',
      {
        title: values.title,
        specialization: values.specialization,
        min_experience_years: Number(values.min_experience_years),
        salary_budget_max: Number(values.salary_budget_max),
      },
      'Вакансия создана',
    );
  }
  if (form.id === 'candidate-form') {
    await mutation(
      'POST',
      '/candidates',
      {
        name: values.name,
        specialization: values.specialization,
        experience_years: Number(values.experience_years),
        salary_expectation: Number(values.salary_expectation),
      },
      'Кандидат добавлен',
    );
  }
  if (form.id === 'propose-form') {
    const filtered = state.vacancies.filter(
      (vacancy) =>
        (state.filter === 'all' || vacancy.status === state.filter) &&
        `${vacancy.title} ${vacancy.specialization}`
          .toLowerCase()
          .includes(state.search.toLowerCase()),
    );
    const vacancyId =
      filtered.find((vacancy) => vacancy.vacancy_id === state.selectedVacancy)?.vacancy_id ||
      filtered[0]?.vacancy_id;
    await mutation(
      'POST',
      `/vacancies/${vacancyId}/applications`,
      { candidate_id: Number(values.candidate_id) },
      'Кандидат предложен компании',
    );
  }
  if (form.id === 'reject-form') {
    await mutation(
      'POST',
      `/applications/${values.application_id}/reject`,
      { reason: values.reason },
      'Кандидатура отклонена',
    );
  }
  if (form.id === 'check-form') {
    if (!safePath(values.path)) {
      $('#form-error').textContent =
        'Путь должен начинаться с / и содержать только символы URL без параметров';
      return;
    }
    if (values.body.trim()) {
      try {
        JSON.parse(values.body);
      } catch {
        $('#form-error').textContent = 'Некорректный JSON в теле запроса';
        return;
      }
    }
    state.checks.push({
      name: values.name,
      method: values.method,
      path: values.path,
      expected: Number(values.expected),
      body: values.body.trim() || undefined,
      field: values.field.trim() || undefined,
      equals: values.equals.trim() || undefined,
    });
    saveChecks();
    render();
    toast('Проверка сохранена');
  }
  if (form.id === 'api-form') {
    saveApiDraft(form);
    const method = routes[state.apiRoute][0];
    const body = (values.body || '').trim();
    if (!safePath(values.path) || values.path.includes('{')) {
      $('#form-error').textContent = 'Замените параметры пути числовыми ID';
      return;
    }
    if (body) {
      try {
        JSON.parse(body);
      } catch {
        $('#form-error').textContent = 'Некорректный JSON в теле запроса';
        return;
      }
    }
    try {
      state.apiResult = await api(method, values.path, body || undefined, {
        allowError: true,
      });
      render();
      if (method === 'POST' && state.apiResult.status < 400) await refresh();
    } catch (error) {
      $('#form-error').textContent = displayError(error);
    }
  }
});

document.addEventListener('input', (event) => {
  const apiForm = event.target.closest('#api-form');
  if (apiForm) {
    const hint = apiForm.querySelector('[data-api-path-hint]');
    if (event.target.dataset.apiParam) {
      const parameters = Object.fromEntries(
        [...apiForm.querySelectorAll('[data-api-param]')].map((input) => [
          input.dataset.apiParam,
          input.value,
        ]),
      );
      apiForm.elements.path.value = fillApiPath(routes[state.apiRoute][1], parameters);
      if (hint) hint.textContent = '';
    } else if (event.target.name === 'path') {
      const parameters = readApiPathParameters(routes[state.apiRoute][1], event.target.value);
      if (parameters) {
        for (const input of apiForm.querySelectorAll('[data-api-param]')) {
          input.value = parameters[input.dataset.apiParam];
        }
        if (hint) hint.textContent = '';
      } else if (hint) {
        hint.textContent = 'Путь отличается от шаблона выбранного маршрута.';
      }
    }
    saveApiDraft(apiForm);
  }
  if (event.target.id === 'search') {
    state.search = event.target.value;
    const position = event.target.selectionStart;
    render();
    $('#search')?.focus();
    $('#search')?.setSelectionRange(position, position);
  }
});
document.addEventListener('change', (event) => {
  if (event.target.id === 'filter') {
    state.filter = event.target.value;
    render();
  }
  if (event.target.id === 'role' || event.target.id === 'company-id') {
    state.role = $('#role').value;
    state.companyId = Number($('#company-id').value) || 1;
    state.summary = null;
    state.vacancies = [];
    state.candidates = [];
    state.applications = [];
    state.vacancyCounts = [];
    state.selectedApplication = null;
    state.selectedVacancy = null;
    state.selectedCandidate = null;
    state.form = null;
    state.matches = [];
    state.history = [];
    state.checklist = [];
    state.checkResults = {};
    state.detailTab = 'history';
    refresh();
  }
});
$('#journal-toggle').addEventListener('click', () => $('#journal').classList.toggle('open'));
$('#journal-close').addEventListener('click', () => $('#journal').classList.remove('open'));
$('#journal-clear').addEventListener('click', () => {
  state.journal = [];
  renderJournal();
});

// Восстанавливаем сохранённые проверки и загружаем первые данные.
try {
  const saved = JSON.parse(localStorage.getItem('team13-custom-checks') || '[]');
  if (Array.isArray(saved)) state.checks = saved.filter((check) => check && safePath(check.path));
} catch {
  /* ignore invalid local data */
}
$('#role').value = state.role;
$('#company-id').value = String(state.companyId);
render();
refresh().then(async () => {
  if (state.page !== 'applications' || !state.applications.length) return;
  const selected =
    state.applications.find(
      (application) => application.application_id === state.selectedApplication,
    ) || state.applications[0];
  await selectApplication(selected.application_id, state.detailTab);
});
