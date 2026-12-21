"""Interactive acceptance on the isolated local service. Never contact a Plant or OBS process."""
import os
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = "http://127.0.0.1:5173/"
OUT = os.environ.get("PLANT_SHOTS")
issues = []

def snap(p, name):
    if OUT:
        Path(OUT).mkdir(exist_ok=True, parents=True)
        p.screenshot(path=str(Path(OUT) / (name + ".png")), full_page=True)

def visit(browser):
    p = browser.new_page(viewport={"width": 1440, "height": 900}, color_scheme="dark")
    p.on("pageerror", lambda e: issues.append(str(e)))
    def intercept(route):
        url = route.request.url
        if url.startswith(BASE + "api/") or "/__smt/" in url or not url.startswith((BASE,"http://127.0.0.1:18863/", "blob:", "data:")):
            issues.append(url)
            return route.abort()
        route.continue_()
    p.route("**/*",intercept)
    p.goto(BASE+"#/",wait_until="domcontentloaded")
    header=p.locator(".delivery-header-inner")
    header.wait_for()
    for width in [881,961,1101,1280,1440]:
        p.set_viewport_size({"width":width,"height":900})
        assert header.evaluate("el=>el.scrollWidth<=el.clientWidth"),width
    expect(p.get_by_role("button", name="SMT 仿真",exact=True)).to_be_visible()
    click(p,"Plant 集成")
    expect(p.get_by_role("heading", name="Plant 集成工作台")).to_be_visible(timeout=6000)
    p.locator(".fh-scene canvas").wait_for()
    expect(p.locator(".fh-loading")).to_have_count(0,timeout=20000)
    return p

def click(p, label):
    p.get_by_role("button",name=label,exact=True).click(timeout=5000)

def choose(p, label, value):
    p.get_by_role("combobox",name=label,exact=True).click()
    p.get_by_role("option",name=value).click()

def main(browser):
    p=visit(browser)
    expect(p.get_by_role("button", name="启动", exact=True)).to_be_disabled()
    snap(p,"start")
    click(p,"测试连接")
    expect(p.get_by_text("测试通过",exact=False).first).to_be_visible()
    expect(p.get_by_role("button",name="启动",exact=True)).to_be_disabled()
    click(p,"连接")
    expect(p.get_by_text("已连接",exact=True).first).to_be_visible()
    click(p,"发送请求")
    expect(p.get_by_role("dialog")).to_contain_text('"source": "local-preview"')
    snap(p,"json")
    p.keyboard.press("Escape")
    pin=p.locator(".fh-anchor").bounding_box()
    p.mouse.click(pin["x"],pin["y"]+45)
    expect(p.locator(".fh-destination")).to_contain_text("AOI 检测")
    choose(p,"状态字段","states.aoi")
    choose(p,"数字标签","out · 累计下板")
    click(p,"保存绑定")
    expect(p.locator(".fh-tag")).to_contain_text("累计下板")
    snap(p,"linked")
    click(p,"参数下发")
    p.get_by_label("AOI 停检",exact=True).fill("31")
    expect(p.get_by_role("button",name="应用并重跑",exact=True)).to_be_disabled()
    p.get_by_label("AOI 停检",exact=True).fill("7")
    # Lose only the response after the local service accepted the write.
    requests=[]
    def lose_ack(route):
        requests.append(route.request.post_data_json)
        response=route.fetch()
        assert response.ok
        route.fulfill(response=response,body="")
    p.route("http://127.0.0.1:18863/v1/command",lose_ack)
    click(p,"应用并重跑")
    expect(p.get_by_text("参数已回读",exact=False)).to_be_visible()
    p.unroute("http://127.0.0.1:18863/v1/command",lose_ack)
    assert len(requests)==1 and requests[0]["settings"]["stop"]==7
    click_entry=p.locator(".fh-table button").filter(has_text="查询回执").first
    click_entry.click()
    expect(p.locator(".fh-json section").last).to_contain_text(requests[0]["requestId"])
    p.keyboard.press("Escape")
    click(p,"停检前")
    expect(p.locator(".fh-tag")).to_contain_text("作业中")
    click(p,"查看积压")
    expect(p.locator(".fh-tag")).to_contain_text("停检")
    expect(p.locator(".fh-tag")).to_contain_text("54")
    expect(p.locator('[data-station="placer"]')).to_contain_text("阻塞")
    expect(p.locator('[data-station="buffer"]')).to_contain_text("5/5")
    snap(p,"stopped")
    p.get_by_title("设备特写").click()
    p.wait_for_timeout(1100)
    snap(p,"aoi")
    p.get_by_title("全线视角").click()
    for width,height in [(1366,768),(1280,720),(390,844)]:
        p.set_viewport_size({"width":width,"height":height})
        p.wait_for_timeout(200)
        snap(p,"w"+str(width))
        assert p.evaluate("document.documentElement.scrollWidth")<=width
        assert p.locator(".fh-scene canvas").bounding_box()["height"]>100
        if width>1000:
            expect(p.get_by_role("button",name="应用并重跑",exact=True)).to_be_in_viewport(ratio=1)
    p.set_viewport_size({"width":1440,"height":900})
    click(p,"模型绑定")
    choose(p,"状态字段","states.placer")
    expect(p.locator(".fh-tag")).to_contain_text("停检")
    click(p,"保存绑定")
    expect(p.locator(".fh-tag")).to_contain_text("阻塞")
    choose(p,"状态字段","states.aoi")
    click(p,"保存绑定")
    expect(p.locator(".fh-tag")).to_contain_text("停检")
    click(p,"恢复后")
    expect(p.locator(".fh-clock")).to_have_text("00:37:30")
    expect(p.locator(".fh-tag")).to_contain_text("作业中")
    click(p,"继续")
    expect(p.get_by_role("button",name="暂停",exact=True)).to_be_enabled()
    click(p,"断开连接")
    frozen=p.locator(".fh-clock").inner_text()
    p.wait_for_timeout(1600)
    expect(p.locator(".fh-clock")).to_have_text(frozen)
    click(p,"重新连接")
    expect(p.locator(".fh-clock")).not_to_have_text(frozen)
    click(p,"暂停")
    expect(p.get_by_role("button",name="继续",exact=True)).to_be_enabled()
    click(p,"跑完本班")
    expect(p.locator(".fh-clock")).to_have_text("08:00:00")
    expect(p.locator(".fh-tag")).to_contain_text("945")
    click(p,"复位")
    expect(p.get_by_role("button",name="启动",exact=True)).to_be_enabled()
    p.emulate_media(color_scheme="light",reduced_motion="reduce")
    p.reload(wait_until="domcontentloaded")
    expect(p.locator(".fh-loading")).to_have_count(0,timeout=20000)
    p.get_by_role("button",name="连接",exact=True).press("Enter")
    expect(p.locator(".fh-tag")).to_contain_text("累计下板")
    p.get_by_title("设备特写").click()
    p.wait_for_timeout(450)
    snap(p,"close")
    click(p,"断开连接")
    click(p,"Plant 实时")
    expect(p.get_by_label("服务地址")).to_have_value("http://127.0.0.1:18861")
    expect(p.locator(".fh-tag")).not_to_contain_text("累计下板")
    # Intercept locally. No network operations reach the Windows bridge or OBS.
    headers={"Origin":BASE[:-1],"X-SMT-Client":"plant-demo-v1"}
    sample=p.request.post("http://127.0.0.1:18863/v1/snapshot",headers=headers,data={"runId":"","after":0}).json()
    calls=[]
    def offline_bridge(route):
        calls.append(route.request.url)
        route.fulfill(json=sample,headers={"Access-Control-Allow-Origin":BASE[:-1]})
    p.route("http://127.0.0.1:18861/v1/snapshot",offline_bridge)
    p.wait_for_timeout(200)
    assert not calls
    click(p,"测试连接")
    expect(p.get_by_role("alert")).to_contain_text("响应来源")
    sample.pop("source")
    sample.update(session="0123456789AB",runId="0123456789AB",modelSha256="a"*64,version="fixture",out=8)
    click(p,"测试连接")
    expect(p.get_by_role("alert")).to_contain_text("事件与工位计数不一致")
    sample["out"]=0
    click(p,"连接")
    expect(p.locator(".fh-connection")).to_have_text("已连接")
    expect(p.get_by_role("button",name="同屏",exact=True)).to_be_visible()
    expect(p.locator(".fh-tag")).not_to_contain_text("累计下板")
    expect(p.get_by_role("button", name="启动", exact=True)).to_be_disabled()
    click(p,"启用控制")
    expect(p.get_by_role("button", name="启动", exact=True)).to_be_enabled()
    sample["capturedAt"]-=6000
    expect(p.locator(".fh-connection")).to_have_text("正在重连")
    expect(p.get_by_role("button", name="启动", exact=True)).to_be_disabled()
    sample.update(seq=sample["seq"]+1,capturedAt=int(time.time()*1000))
    expect(p.locator(".fh-connection")).to_have_text("已连接")
    expect(p.get_by_role("button", name="启动", exact=True)).to_be_disabled()
    click(p,"断开连接")
    count=len(calls)
    p.goto(BASE+"?plant=live#/plant-workbench",wait_until="domcontentloaded")
    expect(p.get_by_label("服务地址")).to_have_value("http://127.0.0.1:18861")
    expect(p.locator(".fh-connection")).to_have_text("未连接")
    assert count==len(calls)
    assert not issues, issues
    p.close()
    print("PASS local HTTP, lost receipt, 3D pick and binding, AOI, reconnect, shift, responsive UI, keyboard, isolated Plant protocol fixtures")

if __name__ == "__main__":
    with sync_playwright() as play:
        chrome=play.chromium.launch(channel="chrome", headless=True)
        try:
            main(chrome)
        finally:
            chrome.close()
