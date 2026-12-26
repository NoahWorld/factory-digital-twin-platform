"""Browser acceptance test. Run against the locally started web app, using installed Chrome."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ.get('PLANT_URL', 'http://127.0.0.1:5273/').rstrip('/') + '/'
artifacts = os.environ.get('PLANT_SHOTS')
failures = []


def snap(page, name):
    if artifacts:
        Path(artifacts).mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(Path(artifacts) / (name + '.png')))


def visit(browser, reduced=False):
    page = browser.new_page(viewport={'width': 1440, 'height': 900},
                            reduced_motion='reduce' if reduced else 'no-preference')
    page.on('pageerror', lambda ex: failures.append(str(ex)))
    page.on('request', lambda req: failures.append(req.url) if '/api/' in req.url else None)
    page.on('console', lambda message: failures.append(message.text) if message.type == 'error' else None)
    page.goto(base + '#/plant-demo', wait_until='domcontentloaded')
    page.locator('.smt-host canvas').wait_for(timeout=20000)
    page.locator('.smt-status').wait_for(state='hidden', timeout=15000)
    expect(page.locator('.smt-host canvas')).to_have_count(1)
    expect(page.locator('.smt-process button')).to_have_count(8)
    return page


def check_pan(page):
    # The bottleneck label projects a fixed point in the scene onto the canvas.
    canvas = page.locator('.smt-host canvas')
    pin = page.locator('.smt-pin button')
    expect(pin).to_be_visible()
    box = canvas.bounding_box()
    origin = pin.bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    page.mouse.move(x, y)
    page.mouse.down(button='right')
    page.mouse.move(x + 96, y + 48, steps=6)
    page.wait_for_function("""start => {
        const p = document.querySelector('.smt-pin button').getBoundingClientRect();
        return Math.abs(p.x - start.x - 96) < 12 && Math.abs(p.y - start.y - 48) < 6;
    }""", arg=origin, timeout=3000)
    dragged = pin.bounding_box()
    page.mouse.up(button='right')
    page.wait_for_timeout(250)
    assert pin.bounding_box() == dragged, 'pan kept moving after release'
    expect(page.locator('.smt-detail')).to_have_count(0)
    page.get_by_title('全线视角').click()
    page.wait_for_function("""start => {
        const p = document.querySelector('.smt-pin button').getBoundingClientRect();
        return Math.abs(p.x - start.x) < 2 && Math.abs(p.y - start.y) < 2;
    }""", arg=origin, timeout=4000)
    print('PASS right-drag pan, release and full-line view', flush=True)


with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True, args=['--enable-unsafe-swiftshader'])
    page = visit(browser)
    def nav(name):
        page.locator('.smt-header nav').get_by_role('button',name=name,exact=True).click()
    def choose(name):
        page.locator('.smt-presets').get_by_role('button',name=name,exact=True).click()
    time = page.locator('.smt-play time').first
    bar = page.locator('.smt-track input')
    expected = page.locator('.smt-metrics strong').last
    page.get_by_title('暂停', exact=True).click()
    expect(expected).to_contain_text('954')
    before = time.inner_text()
    check_pan(page)
    still = page.locator('.smt-host canvas').screenshot()
    snap(page,'overview')
    page.wait_for_timeout(450)
    assert time.inner_text() == before, 'pause did not hold'
    page.get_by_role('combobox', name='回放速度').click()
    page.get_by_role('option', name='4×', exact=True).click()
    page.get_by_title('播放',exact=True).click()
    expect(time).not_to_have_text(before)
    page.get_by_title('暂停',exact=True).click()
    assert still != page.locator('.smt-host canvas').screenshot(), 'WebGL image did not change'
    print('PASS playback, time and visible movement',flush=True)
    page.locator('.smt-process button').nth(3).click()
    expect(page.locator('.smt-detail h2')).to_have_text('高速贴片')
    page.get_by_title('切换内部结构').click()
    expect(page.get_by_title('切换内部结构')).to_have_attribute('aria-pressed','true')
    page.wait_for_timeout(1500)
    snap(page,'mounter')
    page.keyboard.press('Escape')
    page.get_by_title('跟随一块 PCB 通过八个工位').click()
    page.get_by_title('暂停',exact=True).click()
    expect(page.locator('.smt-itinerary button')).to_have_count(8)
    page.locator('.smt-itinerary button').nth(5).click()
    expect(page.locator('.smt-follow h2')).to_have_text('回流焊')
    page.wait_for_timeout(1400)
    snap(page,'tracking')
    bar.press('End')
    expect(page.locator('.smt-follow h2')).to_have_text('已完成下板')
    page.get_by_title('退出单板跟踪').click()
    bar.press('End')
    expect(page.locator('.smt-metrics strong').first).to_contain_text('954')
    bar.press('Home')
    expect(time).to_have_text('00:00:00')
    expect(page.locator('.smt-metrics strong').first).to_have_text('0 块')
    print('PASS cutaway, guided board and shift boundaries',flush=True)
    nav('仿真推演')
    choose('贴片提速')
    expect(expected).to_contain_text('1,193')
    expect(page.locator('.smt-forecast')).to_contain_text('AOI 检测')
    choose('协同提速')
    expect(expected).to_contain_text('1,432')
    page.get_by_role('slider', name='AOI 节拍').press('ArrowRight')
    expect(page.locator('.smt-scenario')).to_contain_text('自定义方案')
    expect(expected).not_to_contain_text('1,432')
    nav('方案对比')
    expect(page.locator('.smt-compare tbody tr')).to_have_count(5)
    nav('仿真推演')
    choose('检测停机')
    expect(time).to_have_text('00:32:00')
    expect(page.locator('.smt-process button').nth(6)).to_contain_text('停检')
    expect(page.locator('.smt-process button').nth(3)).to_contain_text('阻塞')
    expect(page.locator('.smt-process button').nth(4)).to_contain_text('5/5')
    page.get_by_title('切换内部结构').click()
    page.wait_for_timeout(1200)
    snap(page,'simulation')
    nav('方案对比')
    expect(page.locator('.smt-compare tbody tr')).to_have_count(4)
    snap(page,'comparison')
    page.locator('.smt-compare tbody tr').first.locator('button').click()
    expect(expected).to_contain_text('954')
    expect(page.get_by_title('暂停',exact=True)).to_be_visible()
    page.get_by_title('暂停',exact=True).click()
    print('PASS all scenarios, stop and comparison',flush=True)
    for width,height in [(1280,720),(1024,768),(768,1024),(390,844),(320,720)]:
        page.set_viewport_size({'width':width,'height':height})
        nav('仿真推演')
        page.wait_for_timeout(180)
        for name in ['.smt-header','.smt-top','.smt-panel','.smt-process','.smt-play']:
            box = page.locator(name).evaluate('(el) => [el.scrollWidth,el.clientWidth]')
            assert box[0] <= box[1]+2, (width,name,box)
        if width==390:
            snap(page,'mobile')
        nav('数字孪生')
    page.set_viewport_size({'width':1440,'height':900})
    page.locator('.smt-brand').click()
    page.locator('.delivery-header nav').get_by_role('button',name='SMT 仿真').click()
    page.locator('.smt-host canvas').wait_for()
    page.close()
    reduced = visit(browser,True)
    expect(reduced.get_by_title('播放',exact=True)).to_be_visible()
    check_pan(reduced)
    browser.close()
    assert not failures, failures
    print('PASS viewport widths, public route, reduced motion and zero business API requests')
