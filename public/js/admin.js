import {
  $,
  $$,
  e,
  api,
  state,
  icon,
  date,
  dateTime,
  status,
  modal,
  closeModal,
  toast,
  path,
  send,
  confirmAction,
  formData,
  onForm,
  empty,
  pagination,
  avatar,
  logo,
  verified,
  fmt,
} from './ui.js';
import { field, area, email, phone, formActions } from './fields.js';
import {
  heading,
  dashBody,
  button,
  link,
  table,
  toolbar,
  section,
  charts,
  currentQuery,
} from './workspace.js';
import { bindCompany, companyForm } from './employer.js';

const adminLink = (route, label, iconName) => button('/api/admin/' + route, label, iconName, 'btn-outline');
const actions = (id, label = 'Manage') =>
  `<button type="button" class="text-link" data-record="${id}">${label}</button>`;
const remove = (id, label = 'Remove') =>
  `<button class="icon-button danger-text" type="button" data-delete="${id}" title="${label}" aria-label="${label}">${icon('trash-can', 'regular')}</button>`;
const selectOptions = (arr) => arr.map((v) => ({ id: v, name: v.charAt(0).toUpperCase() + v.slice(1) }));
const companyOptions = selectOptions(['pending', 'approved', 'rejected']);
const refresh = () => location.reload();
function bindRecords(data, handler, del) {
  for (const [attr, fn] of [
    ['record', handler],
    ['delete', del],
  ]) {
    for (const el of $$('[data-' + attr + ']', dashBody()))
      el.onclick = async () => {
        try {
          await fn(data.items.find((r) => r.id === Number(el.dataset[attr])));
        } catch (err) {
          toast(err.message, 'error');
        }
      };
  }
}
async function users() {
  heading('User Management', 'Search, edit and manage registered accounts.');
  const data = await api('/admin/users?' + currentQuery());
  const roleNames = { seeker: 'Job seeker', employer: 'Employer', admin: 'Administrator' };
  const form = toolbar('Name or email', [
    ['role', 'All accounts', Object.entries(roleNames).map(([id, name]) => ({ id, name }))],
    ['status', 'All statuses', selectOptions(['active', 'blocked'])],
  ]);
  dashBody().innerHTML = section(
    '',
    form +
      table(
        ['Account', 'Role', 'Joined', 'Status', 'Actions'],
        data.items.map((u) => [
          `<div class="flex">${avatar(u.name, u.avatar)}<div><b>${e(u.name)}</b><small>${e(u.email)}</small></div></div>`,
          roleNames[u.role],
          date(u.created_at),
          status(u.status),
          u.role === 'admin' ? '<small>Protected</small>' : actions(u.id),
        ])
      ) +
      pagination(data)
  );
  bindRecords(data, editUser);
}
function editUser(u) {
  const employer = u.role === 'employer',
    blocked = u.status === 'blocked';
  const url = '/admin/users/' + u.id;
  const box = modal(
    'Manage account',
    `<div class="stack"><div class="row"><h3>${e(u.name)}</h3>${status(u.status)}</div>
    ${
      employer
        ? `<p>${e(u.email)} · ${e(u.phone)}</p><button type="button" id="edit-company" class="btn btn-outline">Edit company &amp; contact details</button>`
        : `<form class="stack" id="edit-user">${field('name', 'Full name', { value: u.name, max: 120 }) + email(u.email) + phone(u.phone) + field('location', 'Location', { value: u.location, max: 120 }) + formActions('Save changes')}</form>`
    }
    <div class="record-block row"><button type="button" id="block" class="btn btn-muted">${blocked ? 'Reactivate' : 'Block'} account</button><button type="button" id="delete-user" class="btn btn-danger">Delete account</button></div></div>`
  );
  if (employer)
    $('#edit-company', box).onclick = async () => {
      try {
        openCompanyEditor(await api('/manage/companies/' + u.company_id));
      } catch (err) {
        closeModal();
        toast(err.message, 'error');
      }
    };
  else
    onForm('#edit-user', async (f) => {
      await send(url, formData(f), 'PUT');
      refresh();
    });
  $('#block', box).onclick = () =>
    confirmAction(
      blocked ? 'Reactivate account?' : 'Block account?',
      blocked
        ? `Allow ${u.name} to sign in again?`
        : `This ends active sessions for ${u.name} and hides any public listings.`,
      blocked ? 'Reactivate' : 'Block',
      async () => {
        await send(url, { status: blocked ? 'active' : 'blocked' }, 'PATCH');
        refresh();
      },
      !blocked
    );
  $('#delete-user', box).onclick = () =>
    confirmAction(
      'Permanently delete account?',
      `Delete ${u.name}, all associated files, applications and ${employer ? 'company listings' : 'profile details'}? This cannot be undone.`,
      'Delete',
      async () => {
        await send(url, {}, 'DELETE');
        refresh();
      },
      true
    );
}
function openCompanyEditor(c) {
  modal('Edit company', companyForm(c, true), true);
  bindCompany(c, true);
}
async function employers() {
  heading('Employer Management', 'Review company information, approve accounts and verify employers.');
  const data = await api('/admin/employers?' + currentQuery());
  dashBody().innerHTML = section(
    '',
    toolbar('Company, industry or email', [['status', 'All statuses', companyOptions]]) +
      table(
        ['Company', 'Industry', 'Account', 'Review', 'Actions'],
        data.items.map((c) => [
          `<div class="flex">${logo(c.name, c.logo, 'sm')}<div><b>${e(c.name)} ${verified(c.verified)}</b><small>${e(c.email)}</small></div></div>`,
          `<div class="wrap-text">${e(c.industry)}</div>`,
          status(c.status),
          status(c.approval_status),
          actions(c.id, 'Review'),
        ])
      ) +
      pagination(data)
  );
  bindRecords(data, (c) => {
    const box = modal(
      'Review company',
      `<div class="record-block stack"><div class="profile-head">${logo(c.name, c.logo)}<div><h3>${e(c.name)} ${verified(c.verified)}</h3><p>${e(c.industry)}</p></div></div>
      <p class="preserve">${e(c.description)}</p><p>${e(c.email)} · ${e(c.phone)}<br>${e(c.address)}</p>
      <div class="row"><a target="_blank" rel="noopener noreferrer" class="text-link" href="${e(c.website)}">Website ${icon('arrow-up-right-from-square')}</a><button class="text-link" type="button" id="edit-company">Edit company ${icon('pen')}</button></div></div>
      <form class="record-block stack" id="review-company">${field('approval_status', 'Review decision', { items: companyOptions, value: c.approval_status })}
        <label class="check"><input type="checkbox" name="verified" ${c.verified ? 'checked' : ''}> Show verified employer badge</label>
        <p class="hint">Only approved employers can have a badge and public listings. Save to notify the employer.</p><button class="btn" type="submit">Save review</button>
      </form>`
    );
    $('#edit-company', box).onclick = () => openCompanyEditor(c);
    const form = $('form', box),
      verify = form.elements.verified;
    const toggle = () => {
      verify.disabled = form.elements.approval_status.value !== 'approved';
      if (verify.disabled) verify.checked = false;
    };
    form.elements.approval_status.onchange = toggle;
    toggle();
    onForm(form, async (f) => {
      await send(
        '/manage/companies/' + c.id,
        { approval_status: f.elements.approval_status.value, verified: verify.checked },
        'PATCH'
      );
      refresh();
    });
  });
}
const groups = {
  categories: {
    title: 'Job Categories',
    singular: 'category',
    headings: ['Category', 'Jobs', 'Icon', 'Actions'],
    row: (c) => [
      `<div class="flex">${icon(c.icon)} <b>${e(c.name)}</b></div>`,
      fmt(state.categories.find((k) => k.id === c.id)?.count),
      e(c.icon),
    ],
    fields: (c) =>
      field('name', 'Category name', { value: c.name, max: 90 }) +
      field('icon', 'Icon', { items: state.options.icons, value: c.icon || 'briefcase' }),
  },
  testimonials: {
    title: 'Testimonials',
    singular: 'testimonial',
    headings: ['Name', 'Quote', 'Actions'],
    row: (c) => [
      `<div class="flex">${avatar(c.name, c.avatar)}<div><b>${e(c.name)}</b><small>${e(c.role)}</small></div></div>`,
      `<div class="wrap-text">${e(c.quote)}</div>`,
    ],
    fields: (c) =>
      field('name', 'Name', { value: c.name, max: 120 }) +
      field('role', 'Job title or role', { value: c.role, max: 140 }) +
      area('quote', 'Quote', c.quote, { max: 600 }),
  },
  articles: {
    title: 'Career Advice',
    singular: 'article',
    headings: ['Title', 'Topic', 'Published', 'Actions'],
    row: (c) => [`<b>${e(c.title)}</b>`, e(c.topic), date(c.created_at)],
    fields: (c) =>
      field('title', 'Article title', { value: c.title, max: 170 }) +
      field('topic', 'Topic', { value: c.topic, max: 80 }) +
      field('image', 'Cover photo', { items: state.options.covers, value: c.image || 'career' }) +
      area('summary', 'Short summary', c.summary, { max: 400, rows: 3 }) +
      area('body', 'Body', c.body, {
        max: 14000,
        rows: 10,
        help: 'Separate paragraphs with a blank line. Start headings with ## and a space.',
      }),
  },
};
const tabs = {
  site: 'Site content',
  categories: 'Job categories',
  testimonials: 'Testimonials',
  articles: 'Career advice',
};
const subnav = () =>
  `<div class="subnav">${Object.entries(tabs)
    .map(
      ([key, title]) => `<a class="${path.endsWith(key) ? 'current' : ''}" href="/admin/${key}">${title}</a>`
    )
    .join('')}</div>`;
async function content(type) {
  const cfg = groups[type],
    base = '/admin/content/' + type;
  heading(
    cfg.title,
    'Manage what visitors see on Elevate.',
    `<button type="button" class="btn" id="add-record">${icon('plus')} Add ${cfg.singular}</button>`
  );
  const data = await api(base + '?' + currentQuery());
  dashBody().innerHTML =
    subnav() +
    section(
      '',
      table(
        cfg.headings,
        data.items.map((c) => [
          ...cfg.row(c),
          `<div class="flex">${actions(c.id, 'Edit') + remove(c.id, 'Delete ' + cfg.singular)}</div>`,
        ]),
        empty('No entries yet', 'Use Add to create the first one.')
      ) + pagination(data)
    );
  function edit(c = {}) {
    const box = modal(
      (c.id ? 'Edit ' : 'Add ') + cfg.singular,
      `<form class="stack">${cfg.fields(c) + formActions(c.id ? 'Save changes' : 'Add ' + cfg.singular)}</form>`,
      type === 'articles'
    );
    onForm($('form', box), async (f) => {
      await send(base + (c.id ? '/' + c.id : ''), formData(f), c.id ? 'PUT' : 'POST');
      refresh();
    });
  }
  $('#add-record').onclick = () => edit();
  bindRecords(data, edit, (c) =>
    confirmAction(
      'Delete ' + cfg.singular + '?',
      `Remove ${c.name || c.title} from the portal?`,
      'Delete',
      async () => {
        await send(base + '/' + c.id, {}, 'DELETE');
        refresh();
      },
      true
    )
  );
}
function site() {
  heading('Website Management', 'Edit the homepage, contact information and policies.');
  const s = state.site;
  dashBody().innerHTML =
    subnav() +
    `<form id="site-form" class="stack">
    ${section('Main content', `<div class="form-grid">${area('hero_subtitle', 'Homepage introduction', s.hero_subtitle, { max: 220, rows: 2 }) + area('about', 'About us', s.about, { max: 3000, rows: 6 })}</div>`)}
    ${section('Contact information', `<p class="hint">Add official social profiles, or leave them all blank to show sharing links instead.</p><div class="form-grid">${email(s.email) + phone(s.phone) + field('address', 'Address', { value: s.address, max: 190, wide: true }) + ['linkedin', 'twitter', 'facebook', 'instagram'].map((name) => field(name, name === 'twitter' ? 'X / Twitter' : name === 'linkedin' ? 'LinkedIn' : name[0].toUpperCase() + name.slice(1), { type: 'url', value: s[name], max: 255, required: false, help: 'Leave blank to hide this link.' })).join('')}</div>`)}
    ${section('Legal pages', `<p class="hint">Place a blank line between paragraphs. Begin headings with ## and a space.</p><div class="stack">${area('privacy', 'Privacy policy', s.privacy, { rows: 9, max: 14000 }) + area('terms', 'Terms and conditions', s.terms, { rows: 9, max: 14000 })}</div>`)}
    ${formActions('Save website content')}</form>`;
  onForm('#site-form', async (f) => {
    await send('/admin/site', formData(f), 'PUT');
    location.assign('/admin/site?updated=site');
  });
}
async function subscribers() {
  const data = await api('/admin/subscribers?' + currentQuery());
  heading(
    'Newsletter',
    'Review subscriber email addresses and send updates.',
    `<div class="flex">${adminLink('subscribers.csv?' + currentQuery(), 'Export CSV', 'download')}<button class="btn" id="compose">${icon('pen')} Compose</button></div>`
  );
  dashBody().innerHTML = section(
    '',
    toolbar('Search email addresses') +
      table(
        ['Subscriber', 'Joined', 'Actions'],
        data.items.map((r) => [`<b>${e(r.email)}</b>`, date(r.created_at), remove(r.id, 'Unsubscribe')])
      ) +
      pagination(data)
  );
  bindRecords(data, null, (r) =>
    confirmAction(
      'Unsubscribe address?',
      `Stop sending the newsletter to ${r.email}?`,
      'Unsubscribe',
      async () => {
        await send('/admin/subscribers/' + r.id, {}, 'DELETE');
        refresh();
      },
      true
    )
  );
  $('#compose').onclick = () => {
    const box = modal(
      'Send newsletter',
      `<form class="stack"><p class="notice">This email goes to all current subscribers, not just search results. An unsubscribe link is added automatically.</p>
      ${field('subject', 'Subject', { max: 180 }) + area('message', 'Message', '', { max: 6000, rows: 8 })}<label class="check"><input type="checkbox" required> I’m ready to send this newsletter to all subscribers.</label>${formActions('Send newsletter')}</form>`,
      true
    );
    onForm($('form', box), async (f) => {
      const data = await send('/admin/newsletter', formData(f));
      closeModal();
      toast(`Newsletter queued for ${fmt(data.queued)} subscribers.`);
    });
  };
}
async function inquiries() {
  const data = await api('/admin/inquiries?' + currentQuery());
  heading('Contact Inbox', 'Read messages from the contact page and reply by email.');
  dashBody().innerHTML = section(
    '',
    toolbar('', [['status', 'All messages', selectOptions(['pending', 'replied'])]]) +
      table(
        ['From', 'Subject', 'Received', 'Status', 'Actions'],
        data.items.map((r) => [
          `<b>${e(r.name)}</b><small>${e(r.email)}</small>`,
          `<div class="wrap-text">${e(r.subject)}</div>`,
          date(r.created_at),
          status(r.reply ? 'Replied' : 'Pending'),
          actions(r.id, 'View'),
        ])
      ) +
      pagination(data)
  );
  bindRecords(data, (r) => {
    const box = modal(
      r.subject,
      `<div class="stack"><b>${e(r.name)} · ${e(r.email)}</b><p class="preserve">${e(r.message)}</p>
      ${r.reply ? `<div class="notice"><b>Replied ${dateTime(r.replied_at)}</b><br><span class="preserve">${e(r.reply)}</span></div>` : `<form class="stack">${area('reply', 'Email reply', '', { rows: 6 }) + formActions('Send reply')}</form>`}</div>`
    );
    if (!r.reply)
      onForm($('form', box), async (f) => {
        await send(`/admin/inquiries/${r.id}/reply`, formData(f));
        refresh();
      });
  });
}
async function reports() {
  heading(
    'Reports & Analytics',
    'Monthly activity for the past six months, including the current month.',
    adminLink('reports.csv', 'Export CSV', 'download')
  );
  const { monthly } = await api('/admin/reports');
  dashBody().innerHTML =
    charts(monthly) +
    section(
      'Monthly breakdown',
      table(
        ['Month', 'Registrations', 'Job postings', 'Applications', 'Placements'],
        monthly.map((r) => [
          `<b>${e(r.month_key)}</b>`,
          fmt(r.registrations),
          fmt(r.jobs),
          fmt(r.applications),
          fmt(r.placements),
        ])
      ),
      link('/admin/applications', 'Application reports')
    );
}
export async function adminPage(name) {
  if (Object.hasOwn(groups, name)) return content(name);
  const sections = { users, employers, site, subscribers, inquiries, reports };
  if (Object.hasOwn(sections, name)) return sections[name]();
  dashBody().innerHTML = empty('Section not found', '', '/admin', 'Overview');
}
