import { $, params, path, formData, onForm, send, state, e, icon, safeUrl, dashboard } from './ui.js';
import { companyFields, personFields, email, password, enablePasswords } from './fields.js';

export function initAuth(page) {
  const root = $('#auth-view'),
    admin = path === '/admin/login',
    signup = page === 'register';
  if (state.user && !admin && path !== '/reset') {
    root.innerHTML = `<h1>You’re signed in</h1><p>Signed in as ${e(state.user.email)}. To use a different account, log out from the account menu first.</p><a href="${dashboard()}" class="btn full">Go to dashboard</a>`;
    return;
  }
  enablePasswords();
  if (path === '/forgot' || path === '/reset') return recovery(root);
  const next = safeUrl(params.get('next') || '', '');
  const defaultRole = admin ? 'admin' : params.get('role') === 'employer' ? 'employer' : 'seeker';
  const link = (route, role) =>
    `/${route}?role=${role}${next && next !== '/' ? '&amp;next=' + encodeURIComponent(next) : ''}`;
  function render(role) {
    const employer = role === 'employer';
    root.classList.toggle('registration', signup);
    root.innerHTML = `${admin ? `<span class="color-box">${icon('shield-halved')}</span>` : ''}
      <h1>${admin ? 'Administrator login' : signup ? 'Create your account' : 'Welcome back'}</h1>
      <p>${admin ? 'Sign in to manage Elevate Workforce Solutions.' : signup ? (employer ? 'Register your company or recruitment agency.' : 'Start building your professional profile.') : employer ? 'Log in to post jobs and review applications.' : 'Log in to save jobs and manage your applications.'}</p>
      ${
        admin
          ? ''
          : `<div class="role-picker" aria-label="Account type">${[
              ['seeker', 'Job Seeker', 'user'],
              ['employer', 'Employer', 'building'],
            ]
              .map(
                ([key, label, s]) =>
                  `<a data-role="${key}" href="${link(page, key)}" class="${role === key ? 'active' : ''}">${icon(s)}${label}</a>`
              )
              .join('')}</div>`
      }
      <form id="auth-form" class="form-grid">
        ${signup ? (employer ? companyFields() : personFields()) : email('', employer ? 'Official email' : 'Email address', true)}
        ${password('password', 'Password', signup, !signup)}${signup ? password('confirm', 'Confirm password', true) : ''}
        ${signup ? `<p class="span-full small">Use 8 or more characters with at least one letter and one number. By registering you agree to our <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy Policy</a>.</p>` : `<a href="/forgot" class="span-full forgot-link">Forgot password?</a>`}
        <div class="form-error" role="alert" hidden></div>
        <button class="btn btn-lg span-full" type="submit">${signup ? 'Create account' : 'Log in'} ${icon('arrow-right')}</button>
      </form>
      ${admin ? '<p class="auth-foot"><a href="/login">Job seeker &amp; employer login</a></p>' : `<p class="auth-foot">${signup ? 'Already have an account?' : 'New to Elevate?'} <a href="${link(signup ? 'login' : 'register', role)}">${signup ? 'Log in' : 'Register'}</a></p>`}`;
    onForm('#auth-form', async (form) => {
      const data = formData(form);
      if (signup && data.password !== data.confirm) throw new Error('Passwords must match.');
      const { user } = await send('/auth/' + page, { ...data, role });
      const returnTo = /^\/(jobs|companies|dashboard)(\/|\?|$)/.test(next) && !admin;
      location.assign(returnTo ? next : dashboard(user));
    });
  }
  render(defaultRole);
}
function recovery(root) {
  const reset = path === '/reset';
  root.innerHTML = `<h1>${reset ? 'Set a new password' : 'Reset your password'}</h1><p>${reset ? 'Use at least 8 characters with a letter and a number.' : 'Enter your account email for a password reset link.'}</p>
    <form class="stack" id="recovery-form">${reset ? password('password', 'New password', true) + password('confirm', 'Confirm password', true) : email()}<button type="submit" class="btn">${reset ? 'Save password' : 'Send reset link'}</button></form><p class="auth-foot"><a href="/login">Return to login</a></p>`;
  onForm('#recovery-form', async (form) => {
    await send('/auth' + path, { ...formData(form), token: params.get('token') });
    root.innerHTML = `<h1>${reset ? 'Password updated' : 'Check your inbox'}</h1><p>${reset ? 'Sign in using your new password.' : 'If the address belongs to an active account, we’ll send a reset link valid for 30 minutes.'}</p><a href="/login" class="btn full">Go to login</a>`;
  });
}
