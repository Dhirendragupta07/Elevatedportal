import { $, e, icon, params, path, options, fmt, empty, query } from './ui.js';
export const dashBody = () => $('#dash-body');
export function heading(title, subtitle = '', actions = '') {
  document.title = title + ' | Elevate';
  $('#dash-heading').innerHTML =
    `<div><h1>${e(title)}</h1>${subtitle ? `<p>${e(subtitle)}</p>` : ''}</div>${actions}`;
}
export const link = (url, label, symbol = 'arrow-right') =>
  `<a class="text-link" href="${e(url)}">${e(label)} ${icon(symbol)}</a>`;
export const button = (url, label, symbol = '', style = '') =>
  `<a href="${e(url)}" class="btn ${style}">${symbol ? icon(symbol) : ''}${e(label)}</a>`;
export const section = (title, html, action = '') =>
  `<section class="dashboard-section">${title ? `<div class="section-head"><h2>${e(title)}</h2>${action}</div>` : ''}${html}</section>`;
export function table(headers, rows, fallback = empty('No results', 'Try another search or filter.')) {
  if (!rows.length) return fallback;
  return `<div class="table-wrap"><table class="data-table"><thead><tr>${headers.map((h) => `<th scope="col">${e(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((item, i) => `<td data-label="${e(headers[i])}">${item}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
export function toolbar(placeholder, filters = [], fixed = {}, extra = '') {
  const showClear = [...params.keys()].some((k) => params.get(k) && k !== 'view' && k !== 'page');
  return `<form class="toolbar" action="${e(path)}" method="get">
    ${placeholder ? `<label class="text-search">${icon('magnifying-glass')}<input class="control" name="q" aria-label="${e(placeholder)}" value="${e(params.get('q'))}" maxlength="100" placeholder="${e(placeholder)}"></label>` : ''}
    ${filters.map(([key, label, values]) => `<select class="control" aria-label="${e(label)}" name="${key}">${options(values, params.get(key), label)}</select>`).join('')}
    ${Object.entries(fixed)
      .map(([key, value]) => `<input type="hidden" name="${key}" value="${e(value)}">`)
      .join('')}
    <button class="btn" type="submit">${placeholder ? 'Search' : 'Filter'}</button>${showClear ? `<a href="${e(path)}" class="text-link">Clear</a>` : ''}${extra}</form>`;
}
export const currentQuery = () => query(Object.fromEntries(params));
export function tiles(items) {
  return `<div class="stat-grid">${items
    .map(([name, value, symbol, url], i) => {
      const tag = url ? 'a' : 'div';
      return `<${tag} class="stat-tile" ${url ? `href="${e(url)}"` : ''}><span class="color-box" data-color="${i}">${icon(symbol)}</span><span><b>${fmt(value)}</b><small>${e(name)}</small></span></${tag}>`;
    })
    .join('')}</div>`;
}
export function charts(months) {
  return `<div class="chart-grid">${[
    ['registrations', 'Monthly registrations'],
    ['jobs', 'Job postings'],
    ['applications', 'Applications'],
    ['placements', 'Successful placements'],
  ]
    .map(([key, label]) => {
      const max = Math.max(1, ...months.map((row) => row[key]));
      return `<section class="dashboard-section"><h3>${label}</h3><div class="chart">${months.map((m) => `<div class="bar" title="${e(m.month_key)}: ${fmt(m[key])}"><b>${fmt(m[key])}</b><i aria-hidden="true" style="height:${Math.round((m[key] * 72) / max)}%"></i><span>${e(m.label)}</span></div>`).join('')}</div></section>`;
    })
    .join('')}</div>`;
}
