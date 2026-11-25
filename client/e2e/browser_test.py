# Real-browser end-to-end suite (Firefox + Selenium). Needs: MongoDB, the API on :5001 seeded with
# `npm run seed`, and the Vite dev server on :5173. See README "Automated tests".
#   pip install selenium && FIREFOX_BIN=/path/to/firefox GECKODRIVER=/path/to/geckodriver python3 client/e2e/browser_test.py
import os, time, sys, json, getpass
os.makedirs('./e2e-shots', exist_ok=True)
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

BASE = os.environ.get('E2E_BASE_URL', 'http://127.0.0.1:5173')
opts = Options()
opts.add_argument('-headless')
opts.binary_location = os.environ.get('FIREFOX_BIN', '/usr/bin/firefox')
svc = Service(os.environ.get('GECKODRIVER', 'geckodriver'), log_output='./e2e-shots/gecko.log')
d = webdriver.Firefox(options=opts, service=svc)
d.set_window_size(1400, 1000)
W = lambda t=12: WebDriverWait(d, t)
fails = 0
def check(label, cond, extra=''):
    global fails
    if not cond: fails += 1
    print(f"  {'pass' if cond else 'FAIL'}  {label}{'' if cond else ' — ' + str(extra)}")
def shot(name): d.save_screenshot(f'./e2e-shots/{name}.png')
def login(email):
    d.get(BASE + '/login')
    W().until(EC.presence_of_element_located((By.ID, 'email')))
    d.find_element(By.ID, 'email').send_keys(email)
    d.find_element(By.ID, 'password').send_keys('oncampus123')
    d.find_element(By.CSS_SELECTOR, 'form button[type=submit]').click()
def path(): return d.execute_script('return location.pathname + location.search')

try:
    print('\nAuth')
    d.get(BASE + '/portal/profile')
    W().until(lambda x: '/login' in path())
    check('unauthenticated visit to a private page → /login', '/login' in path(), path())
    shot('01_login')

    print('\nRegistration through the UI (brand-new student)')
    newmail = f'ui-new-{int(time.time())}@college.edu'
    newphone = os.environ.get('E2E_PHONE') or input('Phone number for the registration SMS, in E.164 format: ').strip()
    W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-login__switch button')))
    [b for b in d.find_elements(By.CSS_SELECTOR, '.oc-login__switch button') if 'Create an account' in b.text][0].click()
    W().until(EC.presence_of_element_located((By.ID, 'name')))
    d.find_element(By.ID, 'name').send_keys('Priya Registered')
    d.find_element(By.ID, 'email').send_keys(newmail)
    d.find_element(By.ID, 'mobileNumber').send_keys(newphone)
    d.find_element(By.ID, 'password').send_keys('short')
    d.find_element(By.CSS_SELECTOR, '.oc-login__otp-button').click()
    W().until(EC.presence_of_element_located((By.CLASS_NAME, 'oc-login__otp-message')))
    d.find_element(By.CSS_SELECTOR, 'form button[type=submit]').click(); time.sleep(0.8)
    check('8-character minimum blocks a weak password in the browser', '/login' in path())
    d.find_element(By.ID, 'password').clear(); d.find_element(By.ID, 'password').send_keys('a-solid-password')
    d.find_element(By.ID, 'otp').send_keys(getpass.getpass('Enter the SMS verification code: '))
    d.find_element(By.CSS_SELECTOR, 'form button[type=submit]').click()
    W().until(lambda x: path().startswith('/portal/calendar'))
    check('registering signs the student straight in', path().startswith('/portal/calendar'), path())
    W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-sidebar__user')))
    check('new student sees their own name', d.find_element(By.CSS_SELECTOR, '.oc-sidebar__user').text == 'Priya Registered')
    time.sleep(1.5)
    check('calendar renders for a student with no applications (no crash)', len(d.find_elements(By.CSS_SELECTOR, '.oc-day')) == 42)
    d.get(BASE + '/portal/profile'); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-profile'))); time.sleep(1)
    check('profile renders empty for a brand-new student', d.find_element(By.NAME, 'phone').get_attribute('value') == '')
    check('no resume yet — prompt shown', 'No resume uploaded yet' in d.page_source)
    d.find_element(By.CSS_SELECTOR, '.oc-sidebar__signout').click(); time.sleep(1)
    d.get(BASE + '/login'); W().until(EC.presence_of_element_located((By.ID, 'email')))
    check('demo-credential hint is limited to dev builds (this is the dev server)', 'Development build only' in d.page_source)

    login('mishraaman6396@gmail.com')
    W().until(lambda x: path().startswith('/portal/calendar'))
    check('login lands on /portal/calendar', path().startswith('/portal/calendar'), path())
    d.refresh(); time.sleep(1.5)
    W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-sidebar')))
    check('still signed in after refresh', path().startswith('/portal/calendar'), path())
    names = [e.text for e in d.find_elements(By.CSS_SELECTOR, '.oc-sidebar__user')]
    check('sidebar shows Aman Mishra (from JWT, no selector)', names == ['Aman Mishra'], names)
    check('no student picker anywhere', len(d.find_elements(By.CSS_SELECTOR, 'select')) == 0)

    print('\nSidebar navigation')
    labels = [e.text.split('\n')[0] for e in d.find_elements(By.CSS_SELECTOR, '.oc-navlink')]
    check('nav order per brief', labels == ['Calendar', 'Notifications', 'Placement Drives', 'Companies & Questions', 'Profile'], labels)

    print('\nCalendar')
    W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-month')))
    time.sleep(1)
    chips = d.find_elements(By.CSS_SELECTOR, '.oc-day__events .oc-chip-event')
    check('calendar grid renders 42 day cells', len(d.find_elements(By.CSS_SELECTOR, '.oc-day')) == 42)
    check('events appear for the logged-in student', len(chips) > 0, len(chips))
    shot('02_calendar')
    check('Google connect card shown (not connected)', 'Connect Google Calendar' in d.page_source)
    check('push prompt hidden because the server has no VAPID keys', len(d.find_elements(By.CSS_SELECTOR, '.oc-push')) == 0)

    print('\nGoogle Calendar connect')
    btn = [b for b in d.find_elements(By.CSS_SELECTOR, '.oc-gcal-connect button') if 'Connect Google Calendar' in b.text][0]
    from selenium.common.exceptions import WebDriverException
    from urllib.parse import urlparse, parse_qs, unquote
    url = ''
    try:
        btn.click(); time.sleep(3); url = d.current_url
    except WebDriverException as e:
        # No route to Google from this sandbox: Firefox shows a DNS error page for the
        # navigation. That error embeds the exact URL the app sent the browser to.
        msg = str(e)
        if 'about:neterror' in msg and 'u=' in msg:
            url = unquote(msg.split('u=', 1)[1].split('&c=')[0])
    check('Connect sends the browser to Google (accounts.google.com)', url.startswith('https://accounts.google.com/'), url[:100])
    if url.startswith('https://accounts.google.com/'):
        q = parse_qs(urlparse(url).query)
        check('  requests only calendar.events + userinfo.email', set(q['scope'][0].split()) == {'https://www.googleapis.com/auth/calendar.events','https://www.googleapis.com/auth/userinfo.email'}, q['scope'])
        check('  asks Google to show the account chooser', 'select_account' in q['prompt'][0], q['prompt'])
        check('  offline access (refresh token) requested', q['access_type'][0] == 'offline')
        check('  redirect_uri is the backend callback on :5001', q['redirect_uri'][0] == 'http://localhost:5001/api/google/callback', q['redirect_uri'])
        check('  state parameter present (CSRF/identity binding)', 'state' in q)
    d.get(BASE + '/portal/calendar'); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-month')))

    print('\nEvent modal')
    d.find_elements(By.CSS_SELECTOR, '.oc-day__events .oc-chip-event')[0].click()
    W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-modal__foot')))
    modal = d.find_element(By.CSS_SELECTOR, '.oc-modal').text
    check('modal shows reminders section', 'Reminders' in modal)
    check('modal has View company information', 'View company information' in modal)
    check('View JD is a disabled placeholder', any(not b.is_enabled() for b in d.find_elements(By.CSS_SELECTOR, '.oc-modal__foot button') if b.text == 'View JD'))
    shot('03_event_modal')
    d.find_element(By.CSS_SELECTOR, '.oc-modal__close').click()

    print('\nLogo navigation')
    d.get(BASE + '/portal/profile'); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-profile')))
    check('on /portal/profile before clicking logo', path() == '/portal/profile', path())
    d.execute_script('window.__spa_marker = 42')   # wiped by any full page reload
    d.find_element(By.CSS_SELECTOR, '.oc-sidebar__brand a').click()
    W().until(lambda x: path().startswith('/portal/calendar'))
    check('logo click → /portal/calendar', path().startswith('/portal/calendar'), path())
    check('client-side navigation (no full reload)', d.execute_script('return window.__spa_marker') == 42)

    print('\nProfile — view, edit, persist')
    d.get(BASE + '/portal/profile'); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-profile')))
    time.sleep(1)
    vals = {i.get_attribute('name'): i.get_attribute('value') for i in d.find_elements(By.CSS_SELECTOR, '.oc-field input')}
    check("Aman's saved data is displayed", vals.get('firstName') == 'Aman' and vals.get('email') == 'mishraaman6396@gmail.com', vals)
    check('fields locked until Edit is clicked', all(not i.is_enabled() for i in d.find_elements(By.CSS_SELECTOR, '.oc-field input')))
    shot('04_profile')
    [b for b in d.find_elements(By.CSS_SELECTOR, '.oc-profile button') if b.text == 'Edit profile'][0].click()
    phone = d.find_element(By.NAME, 'phone'); phone.clear(); phone.send_keys('+91 98765 43210')
    check('email stays read-only while editing', not d.find_element(By.NAME, 'email').is_enabled())
    [b for b in d.find_elements(By.CSS_SELECTOR, '.oc-profile button') if 'Add experience' in b.text][0].click()
    last_company = d.find_elements(By.CSS_SELECTOR, '.oc-repeat__row')[-1].find_elements(By.CSS_SELECTOR, 'input')[0]
    last_company.send_keys('Browser Test Co')
    print('Uploading the required resume before saving the completed profile')
    pdf = './e2e-shots/aman_resume.pdf'
    open(pdf, 'wb').write(b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')
    d.find_element(By.CSS_SELECTOR, '[data-testid=resume-input]').send_keys(pdf)
    W().until(lambda x: 'Resume uploaded' in d.page_source)
    [b for b in d.find_elements(By.CSS_SELECTOR, '.oc-profile button') if b.text == 'Save changes'][0].click()
    W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-banner--ok')))
    check('save confirmation shown', 'Profile saved' in d.page_source)
    d.refresh(); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-profile'))); time.sleep(1)
    check('phone persisted after reload', d.find_element(By.NAME, 'phone').get_attribute('value') == '+91 98765 43210')
    check('new work experience persisted', 'Browser Test Co' in d.execute_script("return [...document.querySelectorAll('.oc-repeat input')].map(i=>i.value).join('|')"))

    print('\nResume upload')
    check('required resume persists and filename is shown', 'aman_resume.pdf' in d.find_element(By.CSS_SELECTOR, '.oc-profile__resume').text)
    btns = [b.text for b in d.find_elements(By.CSS_SELECTOR, '.oc-profile button')]
    check('View and Download offered', 'View' in btns and 'Download' in btns, btns)
    shot('05_profile_resume')

    print('\nPlacement drives')
    d.get(BASE + '/portal/placement-drives'); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-drive')))
    card = d.find_element(By.CSS_SELECTOR, '.oc-drive')
    apply = card.find_element(By.CSS_SELECTOR, 'a[href^="https://forms.example.com"]')
    check('drive card shows Apply → external form in a new tab', apply.get_attribute('target') == '_blank' and 'noopener' in apply.get_attribute('rel'))
    check('missing data shown honestly', 'Information not available.' in card.text)
    shot('06_drives')

    print('\nCompanies and question bank')
    d.get(BASE + '/portal/companies'); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-company')))
    check('company cards load from the database', len(d.find_elements(By.CSS_SELECTOR, '.oc-company')) == 7)
    d.get(BASE + '/portal/companies/infosys/questions'); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-question')))
    check('questions load with filter facets', len(d.find_elements(By.CSS_SELECTOR, '.oc-filters__group')) >= 3)
    shot('07_questions')
    [b for b in d.find_elements(By.CSS_SELECTOR, 'button') if 'Share Your Question' in b.text][0].click()
    W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-qsubmit')))
    geo = d.execute_script("const r=document.querySelector('.oc-qsubmit').getBoundingClientRect();const b=getComputedStyle(document.querySelector('.oc-modal__backdrop'));return {top:r.top,bottom:r.bottom,h:innerHeight,pos:b.position}")
    check('share modal sits inside the viewport', geo['top'] >= 0 and geo['bottom'] <= geo['h'], geo)
    check('share modal has a fixed full-screen backdrop on a fresh page load', geo['pos'] == 'fixed', geo)
    shot('07b_share_modal')
    d.find_element(By.CSS_SELECTOR, '.oc-qsubmit textarea').send_keys('Browser-submitted: reverse a linked list in groups of k.')
    [b for b in d.find_elements(By.CSS_SELECTOR, '.oc-qsubmit button') if 'Submit for review' in b.text][0].click()
    W().until(lambda x: 'Thanks for sharing' in d.page_source)
    check('submission confirmation shown', True)
    [b for b in d.find_elements(By.CSS_SELECTOR, '.oc-qsubmit button') if b.text == 'Done'][0].click()
    time.sleep(1.5)
    check('author sees own question marked pending', 'Pending review' in d.page_source and 'Browser-submitted' in d.page_source)
    shot('08_question_pending')

    print('\nShared styles load on a fresh page (no reliance on visiting another page first)')
    for route in ['/portal/calendar', '/portal/notifications', '/portal/placement-drives', '/portal/companies']:
        d.get(BASE + route); time.sleep(2)
        r = d.execute_script("const c=document.querySelector('.oc-chip');return c?parseFloat(getComputedStyle(c).borderTopLeftRadius):null")
        check(f'{route}: filter chips are styled pills', r is not None and r >= 100, r)

    print('\nNotifications')
    d.get(BASE + '/portal/notifications'); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-page')))
    time.sleep(1.5)
    items = d.find_elements(By.CSS_SELECTOR, '.oc-notif')
    check('notification list renders for this student', len(items) > 0, len(items))
    shot('09_notifications')
    unread_before = len(d.find_elements(By.CSS_SELECTOR, '.oc-notif--unread'))
    check('seeded notification is unread', unread_before > 0, unread_before)
    badge_before = d.find_elements(By.CSS_SELECTOR, '.oc-navlink__badge')
    d.find_elements(By.CSS_SELECTOR, '.oc-notif--unread')[0].click()
    W().until(lambda x: path().startswith('/portal/'))
    d.get(BASE + '/portal/notifications'); time.sleep(2)
    unread_after = len(d.find_elements(By.CSS_SELECTOR, '.oc-notif--unread'))
    check('opening a notification marks it read (persisted)', unread_after == unread_before - 1, (unread_before, unread_after))
    mark_all = [b for b in d.find_elements(By.CSS_SELECTOR, 'button') if b.text == 'Mark all as read']
    if mark_all:
        mark_all[0].click(); time.sleep(1.2)
    check('Mark all as read clears every unread item', len(d.find_elements(By.CSS_SELECTOR, '.oc-notif--unread')) == 0)

    print('\nCross-student privacy through the UI')
    d.find_element(By.CSS_SELECTOR, '.oc-sidebar__signout').click()
    time.sleep(1)
    d.get(BASE + '/portal/profile'); W().until(lambda x: '/login' in path())
    check('after sign-out, private pages redirect to login', '/login' in path())
    login('rohan@college.edu')
    W().until(lambda x: path().startswith('/portal/calendar'))
    d.get(BASE + '/portal/profile'); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-profile'))); time.sleep(1)
    check("Rohan does not see Aman's phone", d.find_element(By.NAME, 'phone').get_attribute('value') in ('', '111'))
    check("Rohan does not see Aman's resume", 'aman_resume.pdf' not in d.page_source)
    d.get(BASE + '/portal/companies/infosys/questions'); W().until(EC.presence_of_element_located((By.CSS_SELECTOR, '.oc-question'))); time.sleep(1)
    check("Rohan does not see Aman's pending question", 'Browser-submitted' not in d.page_source)

    print('\nResponsive (390px mobile)')
    d.set_window_size(390, 844)
    for route in ['/portal/calendar', '/portal/profile', '/portal/placement-drives', '/portal/companies']:
        d.get(BASE + route); time.sleep(2)
        overflow = d.execute_script('return document.documentElement.scrollWidth - window.innerWidth')
        check(f'{route}: no horizontal page overflow', overflow <= 1, f'{overflow}px')
    d.get(BASE + '/portal/calendar'); time.sleep(2)
    pos = d.execute_script("return {cal: document.querySelector('.oc-month').getBoundingClientRect().top, google: document.querySelector('.oc-gcal-connect').getBoundingClientRect().top}")
    check('mobile: calendar appears above the Google promo card', pos['cal'] < pos['google'], pos)
    menu = d.find_element(By.CSS_SELECTOR, '.oc-topbar__menu')
    check('hamburger visible on mobile', menu.is_displayed())
    shot('10_mobile_calendar')
    menu.click(); time.sleep(0.6); shot('11_mobile_menu')
    check('sidebar opens from the hamburger', 'oc-sidebar--open' in d.find_element(By.CSS_SELECTOR, '.oc-sidebar').get_attribute('class'))
    d.set_window_size(390, 844)
    d.get(BASE + '/portal/profile'); time.sleep(2); shot('12_mobile_profile')
finally:
    d.quit()
print(f"\n{'All browser checks passed.' if fails == 0 else str(fails) + ' browser check(s) failed.'}")
sys.exit(0 if fails == 0 else 1)
