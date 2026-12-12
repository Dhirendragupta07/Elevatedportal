import {
  $,
  icon,
  e,
  api,
  state,
  params,
  path,
  pagination,
  date,
  onForm,
  formData,
  send,
  empty,
} from './ui.js';
import { field, area, email } from './fields.js';
const intro = (title, desc = '') =>
  `<section class="page-intro"><div class="container"><h1>${e(title)}</h1>${desc ? `<p>${e(desc)}</p>` : ''}</div></section>`;
export function prose(text) {
  return String(text)
    .split(/\n\n+/)
    .map((part) =>
      part.startsWith('## ') ? `<h2>${e(part.slice(3))}</h2>` : `<p class="preserve">${e(part)}</p>`
    )
    .join('');
}
export async function initContent(page) {
  const el = $('#page-view'),
    site = state.site;
  if (page === 'unsubscribe') {
    el.innerHTML =
      intro('Newsletter preferences') +
      '<div class="prose container section-space"><form id="leave" class="stack"><p>Stop receiving the Elevate newsletter? This does not affect application notifications.</p><button class="btn" type="submit">Unsubscribe</button></form></div>';
    onForm('#leave', async (form) => {
      await send('/unsubscribe', { key: params.get('key') });
      form.innerHTML = empty(
        'Unsubscribed',
        'You’ll no longer receive the Elevate newsletter.',
        '/',
        'Back to home',
        'check'
      );
    });
  } else if (page === 'restricted') {
    el.innerHTML = empty(
      'Administrator access required',
      'Use an administrator account to open this page.',
      '/admin/login',
      'Administrator login',
      'shield-halved'
    );
  } else if (page === 'about') {
    el.innerHTML =
      intro('About Elevate', 'Workforce solutions for job seekers, employers and recruitment agencies.') +
      `<section class="container home-section split"><img src="/images/advice/teammates.webp" alt="Team working around a table"><div><h2>Better connections at work</h2><p class="preserve">${e(site.about)}</p><div class="flex wrap mt"><a href="/register" class="btn">Find work</a><a href="/register?role=employer" class="btn btn-outline">Register a company</a></div></div></section>`;
  } else if (page === 'contact') {
    el.innerHTML =
      intro('Contact Us', 'Questions about job applications, hiring or your account? We’re here to help.') +
      `<div class="container contact-layout section-space"><aside class="stack"><h2>Get in touch</h2>${$('#footer-contact').innerHTML}</aside>
      <form class="card form-grid" id="contact-form">${field('name', 'Full name', { max: 120 }) + email() + field('subject', 'Subject', { wide: true }) + area('message', 'Your message', '', { rows: 6 })}<button class="btn span-full" type="submit">Send message ${icon('paper-plane')}</button></form></div>`;
    onForm('#contact-form', async (form) => {
      await send('/contact', formData(form));
      form.innerHTML = empty(
        'Message sent',
        'Thanks for reaching out. Watch your inbox for a reply.',
        '/',
        'Back to home',
        'envelope-circle-check'
      );
    });
  } else if (page === 'advice') {
    const data = await api('/articles?' + params.toString());
    el.innerHTML =
      intro('Career Advice', 'Practical guides for your job search, interviews and professional growth.') +
      `<div class="container section-space"><div class="article-grid">${data.items.map((a) => `<a class="card article-card" href="/career-advice/${a.id}"><img src="/images/advice/${e(a.image)}.webp" alt=""><div class="stack"><span class="text-link">${e(a.topic)}</span><h3>${e(a.title)}</h3><p>${e(a.summary)}</p><span class="text-link">Read article ${icon('arrow-right')}</span></div></a>`).join('') || empty('No articles published yet')}</div>${pagination(data)}</div>`;
  } else if (page === 'article') {
    const a = await api('/articles/' + Number(path.split('/').at(-1)));
    document.title = a.title + ' | Elevate';
    el.innerHTML = `<article class="prose container section-space"><a class="text-link" href="/career-advice">${icon('arrow-left')} Career Advice</a><h1>${e(a.title)}</h1><div class="meta">${e(a.topic)} · ${date(a.created_at)}</div><img src="/images/advice/${e(a.image)}.webp" alt=""><p><strong>${e(a.summary)}</strong></p>${prose(a.body)}<a class="btn mt" href="/jobs">Explore jobs ${icon('arrow-right')}</a></article>`;
  } else if (page === 'terms' || page === 'privacy') {
    el.innerHTML =
      intro(page === 'terms' ? 'Terms & Conditions' : 'Privacy Policy') +
      `<article class="prose section-space container">${prose(site[page])}<a class="text-link mt" href="/contact">Contact us ${icon('arrow-right')}</a></article>`;
  } else
    el.innerHTML = empty(
      'Page not found',
      'This page may have moved or no longer exists.',
      '/',
      'Return home'
    );
}
