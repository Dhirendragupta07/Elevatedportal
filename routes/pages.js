import { readFileSync } from 'node:fs';
import { Router } from 'express';
const router = Router();
const templates = new Map();
function read(name) {
  if (!templates.has(name) || process.env.NODE_ENV === 'development')
    templates.set(name, readFileSync(new URL(`../views/${name}.html`, import.meta.url), 'utf8'));
  return templates.get(name);
}
// Template keys and page titles are server literals. User data comes via JSON only.
function view(page, title, template = 'page') {
  return (req, res) => {
    const content = read(template).replace('{{search}}', () => read('search'));
    res
      .type('html')
      .set('Cache-Control', 'private, no-store')
      .send(
        read('layout')
          .replace('{{title}}', title)
          .replace('{{page}}', page)
          .replace('{{class}}', page === 'dashboard' ? 'workspace' : '')
          .replace('{{content}}', () => content)
      );
  };
}
router.get('/', view('home', 'Find Your Dream Job', 'index'));
router.get('/jobs', view('jobs', 'Find Jobs', 'jobs'));
router.get('/jobs/:id', view('job', 'Job Details'));
router.get('/companies', view('companies', 'Companies', 'companies'));
router.get('/companies/:id', view('company', 'Company Profile'));
router.get('/career-advice', view('advice', 'Career Advice'));
router.get('/career-advice/:id', view('article', 'Career Advice'));
router.get('/about', view('about', 'About Us'));
router.get('/contact', view('contact', 'Contact Us'));
router.get('/terms', view('terms', 'Terms & Conditions'));
router.get('/privacy', view('privacy', 'Privacy Policy'));
router.get('/unsubscribe', view('unsubscribe', 'Newsletter preferences'));
router.get('/register', view('register', 'Register', 'auth'));
router.get(['/login', '/forgot', '/reset'], view('login', 'Account access', 'auth'));
router.get('/admin/login', view('login', 'Administrator login', 'auth'));
router.get(
  ['/admin', '/admin/:section', '/admin/:section/:id'],
  (req, res, next) => {
    if (!req.user) return res.redirect('/admin/login');
    if (req.user.role !== 'admin') return view('restricted', 'Administrator access')(req, res.status(403));
    next();
  },
  view('dashboard', 'Administration', 'dashboard')
);
router.get(
  ['/dashboard', '/dashboard/:section', '/dashboard/:section/:id'],
  (req, res, next) => {
    const employer = ['post', 'jobs', 'edit'].includes(req.params.section);
    if (!req.user)
      return res.redirect(
        `/login?role=${employer ? 'employer' : 'seeker'}&next=${encodeURIComponent(req.originalUrl)}`
      );
    if (req.user.role === 'admin')
      return res.redirect(
        ['/dashboard/settings', '/dashboard/notifications', '/dashboard/applications'].includes(req.path)
          ? '/admin/' + req.params.section
          : '/admin'
      );
    next();
  },
  view('dashboard', 'My Dashboard', 'dashboard')
);
router.use((req, res) => view('missing', 'Not found')(req, res.status(404)));
export default router;
