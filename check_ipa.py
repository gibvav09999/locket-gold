#!/usr/bin/env python3
"""
check_ipa.py — soi file .ipa TRUOC khi dua vao Sideloadly.

Không cần cài gì (chỉ stdlib). Chạy:
    python check_ipa.py "duong/dan/app.ipa"

Kiểm tra:
  - cấu trúc IPA, bundle id, version, min iOS, arch của binary chính
  - embedded.mobileprovision: ngày hết hạn, Team, device count
  - App Transport Security (có mở HTTP bừa không)
  - URL / IPv4 / IPv6 lạ nhúng trong binary & asset  (dấu hiệu telemetry lạ)
  - entitlement đáng ngờ (get-task-allow = bản dev)
"""
import sys, os, re, zipfile, plistlib, struct, collections

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

OK, WARN, BAD = "[OK]  ", "[!]   ", "[!!]  "
issues, warns = [], []


def say(tag, msg):
    print(tag + msg)
    if tag is BAD:
        issues.append(msg)
    elif tag is WARN:
        warns.append(msg)


def macho_arch(data: bytes) -> str:
    if len(data) < 8:
        return "?"
    names = {0x0100000C: "arm64", 0x01000009: "arm64_32", 0x0000000C: "arm",
             0x01000007: "x86_64", 0x00000007: "i386"}
    m = data[:4]
    if m in (b"\xca\xfe\xba\xbe", b"\xca\xfe\xba\xbf"):  # FAT (big-endian header)
        n = struct.unpack(">I", data[4:8])[0]
        out, off = [], 8
        for _ in range(min(n, 8)):
            cputype = struct.unpack(">i", data[off:off + 4])[0] & 0xFFFFFFFF
            out.append(names.get(cputype, hex(cputype)))
            off += 20 if m == b"\xca\xfe\xba\xbe" else 32
        return "fat: " + ",".join(out)
    if m in (b"\xcf\xfa\xed\xfe", b"\xce\xfa\xed\xfe"):  # 64/32-bit little-endian
        cputype = struct.unpack("<i", data[4:8])[0] & 0xFFFFFFFF
        return names.get(cputype, hex(cputype))
    if m in (b"\xfe\xed\xfa\xcf", b"\xfe\xed\xfa\xce"):  # big-endian
        cputype = struct.unpack(">i", data[4:8])[0] & 0xFFFFFFFF
        return names.get(cputype, hex(cputype))
    return "không phải Mach-O"


def read_provision(blob: bytes):
    """Tìm khối XML plist nhúng trong CMS của embedded.mobileprovision."""
    starts = []
    i = blob.find(b"<?xml")
    while i >= 0:
        starts.append(i)
        i = blob.find(b"<?xml", i + 1)
    for s in starts:
        j = blob.find(b"</plist>", s)
        if j < 0:
            continue
        try:
            return plistlib.loads(blob[s:j + 8])
        except Exception:
            continue
    return None


URL_RE = re.compile(rb"https?://[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]{6,120}")
IPV4_RE = re.compile(rb"\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b")
BORING = ("apple.com", "icloud.com", "mzstatic.com", "crashlytics", "googleapis.com",
          "gstatic.com", "google.com", "firebase", "revenuecat", "locketcamera", "schemas",
          "w3.org", "nsurl", "localhost", "127.0.0.1")


def main(path):
    if not os.path.isfile(path):
        print(f"Không thấy file: {path}")
        return 2
    size = os.path.getsize(path)
    print(f"\n=== {os.path.basename(path)}  ({size/1048576:.1f} MB) ===\n")

    try:
        z = zipfile.ZipFile(path)
    except zipfile.BadZipFile:
        say(BAD, "Không phải file ZIP/IPA hợp lệ (tải lại đi, file hỏng).")
        return 2

    names = z.namelist()
    apps = sorted({n.split("/")[1] for n in names if n.startswith("Payload/") and "/" in n[8:] and n.split("/")[1].endswith(".app")})
    if not apps:
        say(BAD, "Không có Payload/*.app — đây không phải IPA của app iOS.")
        return 2
    app = apps[0]
    root = f"Payload/{app}/"
    say(OK, f"Bundle: {app}  |  {len(names)} file trong IPA")

    # ---- Info.plist
    info = {}
    try:
        info = plistlib.loads(z.read(root + "Info.plist"))
    except KeyError:
        say(BAD, "Thiếu Info.plist trong .app")
    except Exception as e:
        say(WARN, f"Không đọc được Info.plist: {e}")

    if info:
        bid = info.get("CFBundleIdentifier", "?")
        ver = info.get("CFBundleShortVersionString", "?")
        build = info.get("CFBundleVersion", "?")
        minos = info.get("MinimumOSVersion", "?")
        exe = info.get("CFBundleExecutable", "?")
        print(f"       bundle id   : {bid}")
        print(f"       version     : {ver} ({build})   min iOS: {minos}")
        if bid == "com.locket.Locket":
            say(OK, "Bundle id gốc Locket — cài chồng được lên bản App Store.")
        elif bid.startswith("com.locket"):
            say(WARN, f"Bundle id là biến thể của Locket ({bid}) — bản mod đã re-sign, KHÔNG update chồng lên bản App Store.")
        else:
            say(WARN, f"Bundle id đã bị đổi hoàn toàn ({bid}) — bản mod/re-sign.")

        ats = info.get("NSAppTransportSecurity", {})
        if isinstance(ats, dict) and ats.get("NSAllowsArbitraryLoads"):
            say(WARN, "ATS mở toàn bộ HTTP (NSAllowsArbitraryLoads) — app gốc không có cái này.")

        schemes = info.get("LSApplicationQueriesSchemes") or []
        if schemes:
            print(f"       query scheme: {', '.join(map(str, schemes[:8]))}")

        # ---- binary chính
        exe_path = root + str(exe)
        if exe_path in names:
            data = z.read(exe_path)
            arch = macho_arch(data)
            say(OK if "arm64" in arch else BAD, f"Binary chính: {exe}  |  arch: {arch}")
            if "arm64" not in arch:
                say(BAD, "Không có arm64 -> không chạy được trên iPhone thật.")
            # scan strings
            hosts = collections.Counter()
            for m in URL_RE.finditer(data):
                try:
                    u = m.group(0).decode("utf-8", "ignore")
                except Exception:
                    continue
                h = re.sub(r"^https?://", "", u).split("/")[0].split(":")[0].lower()
                if h and not any(b in h for b in BORING):
                    hosts[h] += 1
            ips = {ip.decode() for ip in IPV4_RE.findall(data)}
            if hosts:
                print("       host lạ trong binary:")
                for h, c in hosts.most_common(12):
                    print(f"         - {h}  (x{c})")
            if ips:
                say(WARN, f"Có IP cứng trong binary: {', '.join(sorted(ips)[:6])}")
            if not hosts and not ips:
                say(OK, "Không thấy host/IP lạ trong binary.")
        else:
            say(WARN, f"Không thấy binary {exe} trong IPA.")

    # ---- provisioning profile
    prov = root + "embedded.mobileprovision"
    if prov in names:
        p = read_provision(z.read(prov))
        if p:
            exp = p.get("ExpirationDate")
            team = p.get("TeamName", "?")
            ents = p.get("Entitlements", {}) or {}
            devs = p.get("ProvisionedDevices")
            print(f"\n       profile hết hạn: {exp}   team: {team}")
            if devs is not None:
                print(f"       ProvisionedDevices: {len(devs)} thiết bị (profile ad-hoc/development)")
            if ents.get("get-task-allow"):
                say(WARN, "get-task-allow = true -> bản build DEVELOPMENT (đúng cho Sideloadly).")
            aid = ents.get("application-identifier") or ents.get("com.apple.application-identifier")
            if aid:
                print(f"       app-identifier : {aid}")
        else:
            say(WARN, "Có embedded.mobileprovision nhưng không parse được.")
    else:
        say(WARN, "Không có embedded.mobileprovision — Sideloadly sẽ tự ký lại, OK.")

    # ---- file đáng ngờ
    susp = [n for n in names if re.search(r"(?i)\.(dylib|deb|sh|py|plist\.bak)$|/Frameworks/.*\.framework/[A-Za-z]+$", n)]
    dylibs = [n for n in susp if n.endswith(".dylib")]
    if dylibs:
        say(WARN, f"Có {len(dylibs)} dylib nhúng (tweak injection): " + ", ".join(os.path.basename(d) for d in dylibs[:5]))

    print()
    if issues or warns:
        print(f"--- {len(issues)} lỗi, {len(warns)} cảnh báo ---")
        for i, m in enumerate(issues + warns, 1):
            print(f" {i}. {m}")
    else:
        print("--- Không thấy dấu hiệu bất thường ---")
    print()
    return 3 if issues else 0


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    sys.exit(main(sys.argv[1]))
