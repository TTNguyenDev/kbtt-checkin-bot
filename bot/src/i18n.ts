// All user-facing text, in English and Vietnamese.
// Values may contain {placeholders}; callers must HTML-escape user data before passing it in.

export type Lang = "en" | "vi";
export const LANGS: Lang[] = ["en", "vi"];

const en = {
  "help.guest":
    "👋 Hi! This bot registers your stay with the Vietnamese immigration police, as required by law for foreign guests.\n\n" +
    "• Open the <b>invite link</b> your host sent you to start.\n" +
    "• /checkin — register a guest\n" +
    "• /checkout — tell your host you're leaving early\n" +
    "• /cancel — cancel the form you're filling in\n" +
    "• /language — change language",
  "help.owner":
    "<b>Owner commands</b>\n" +
    "/invite &lt;room&gt; — create an invite link for a guest\n" +
    "/invites — active invite links (revoke)\n" +
    "/checkin [room] — register a guest yourself\n" +
    "/pending — requests waiting for you\n" +
    "/active — guests currently registered (check out one by one)\n" +
    "/checkout — same as /active\n" +
    "/reject &lt;id&gt; — reject a pending request\n" +
    "/language — change language\n" +
    "/whoami — show your chat id\n\n" +
    "API: <code>{base}</code>",
  notConfigured: "This bot isn't configured yet. Your chat id is <code>{chatId}</code> — set it as OWNER_CHAT_ID.",
  whoami: "Your chat id: <code>{chatId}</code>",
  typeText: "Please type your answer as text.",
  cancelled: "Cancelled. Nothing was sent.",
  "lang.choose": "Choose your language:",
  "lang.set": "Language set to English 🇬🇧",

  "invite.usage": "Usage: <code>/invite 101</code> (room number)",
  "invite.created":
    "🔗 Invite for room <b>{room}</b> (valid 48h, works for one Telegram account, up to {max} guests):\n\n{link}\n\nForward this link to the guest.",
  "invite.invalid": "This invite link has expired or is invalid. Please ask your host for a new one.",
  "invite.usedOther": "This invite link was already used from another Telegram account. Please ask your host for a new one.",
  "invite.full": "This invite link has been fully used. Please ask your host for a new one.",
  welcome:
    "👋 Welcome! Your host invited you to register your stay in room <b>{room}</b>.\n\n" +
    "Vietnamese law requires every foreign guest to be registered with the immigration police. " +
    "I'll ask a few questions from your passport; your host reviews them before anything is sent.\n\nType /cancel at any time to stop.",
  "checkin.needInvite": "To register, please open the invite link your host sent you. If it expired, ask your host for a new one.",

  "pending.none": "No pending requests. ✅",
  "active.none": "No guests currently registered by the bot.",
  "active.item": "🏠 Room <b>{room}</b> — {name} ({qt} {passport})\nIn {in} · out {out}",
  "btn.checkoutNow": "🚪 Check out now",
  "reject.usage": "Usage: <code>/reject ABC123</code> (request id)",
  "reject.done": "Request #{id} rejected.",

  "checkout.none": "I don't have any registered stay for you. If you think this is wrong, please contact your host.",
  "checkout.confirm": "Are you leaving now? I'll tell your host to check out:\n{names}",
  "checkout.room": "room",
  "btn.yesLeaving": "✅ Yes, we're leaving",
  "btn.no": "✖️ No",
  "checkout.sent": "📨 Your host has been told you're leaving. Thank you for staying with us! 🙏",
  "checkout.noneShort": "I don't have any registered stay for you.",

  "prompt.name": "What is the guest's <b>full name</b>, exactly as printed on the passport?",
  "prompt.nat":
    "What is the <b>nationality</b>? Type the country name or the 3-letter code on the passport (e.g. <i>United States</i>, <i>USA</i>, <i>Germany</i>).",
  "prompt.passport": "What is the <b>passport number</b>?",
  "prompt.sex": "<b>Sex</b> as shown on the passport:",
  "prompt.dob": "<b>Date of birth</b>? (DD/MM/YYYY — day first, e.g. 25/12/1990)",
  "prompt.inDay": "When did you <b>check in</b>?",
  "prompt.inTime": "What <b>time</b> did you arrive? (24-hour HH:MM, e.g. 14:30) — or tap <b>Now</b>.",
  "prompt.outDate": "When do you plan to <b>check out</b>? (DD/MM/YYYY — day first)",
  "prompt.visa": "Until when is the <b>visa / permitted stay</b> valid? (DD/MM/YYYY, day first — the expiry date on the visa or entry stamp)",
  "prompt.room": "What is the <b>room number</b>?",

  "btn.male": "Male",
  "btn.female": "Female",
  "btn.today": "Today ({d})",
  "btn.yesterday": "Yesterday ({d})",
  "btn.now": "🕒 Now",
  "btn.room": "Room {room}",
  "btn.submit": "✅ Submit to host",
  "btn.startOver": "🔄 Start over",
  "btn.edit": "✏️ {field}",

  "nat.notFound": "I couldn't find that country. Try the English name or the 3-letter code on the passport.",
  "nat.pick": "Tap the right nationality:",
  "nat.vietnamese":
    "This form is for <b>foreign</b> guests. Vietnamese citizens are registered differently — please contact your host. If the guest has another nationality, type that country instead.",
  "nat.selected": "Nationality: <b>{name}</b>",
  "sex.selected": "Sex: <b>{sex}</b>",
  "day.selected": "Check-in day: <b>{d}</b>",
  "yesterdayTypeTime": "You picked yesterday, so please type the arrival time (HH:MM).",
  "confirm.check": "Please check the details:",
  "confirm.useButtons": "Please use the buttons above to submit or edit.",
  "outBeforeIn": "Your check-out date is now before check-in, please enter it again.",
  "fixFirst": "⚠️ Please fix these before submitting:\n{list}",
  "submitted.guest":
    "📨 Sent to your host for review. I'll message you when it's registered.\n\nTraveling with someone? Send /checkin to register the next person.",
  "formExpired": "This form has expired. Use your invite link again.",

  "field.name": "Name",
  "field.nat": "Nationality",
  "field.passport": "Passport",
  "field.sex": "Sex",
  "field.dob": "Birth date",
  "field.inDay": "Check-in",
  "field.outDate": "Check-out",
  "field.visa": "Visa",
  "field.room": "Room",

  "label.name": "Name",
  "label.nat": "Nationality",
  "label.passport": "Passport",
  "label.sex": "Sex",
  "label.dob": "Date of birth",
  "label.in": "Check-in",
  "label.out": "Check-out (planned)",
  "label.visa": "Visa valid until",
  "label.room": "Room",

  "status.pending": "⏳ Waiting for your approval",
  "status.failed": "⚠️ Last submission failed",
  "status.submitted": "✅ Submitted to KBTT",
  "status.rejected": "❌ Rejected",
  "req.checkinTitle": "🛎 <b>Check-in request</b> #{id}",
  "req.checkoutTitle": "🚪 <b>Early checkout request</b> #{id}",
  "req.apiSaid": "API said: <i>{msg}</i>",
  "req.expired": "This request has expired.",
  "req.fixSent": "↩️ Sent back to the guest for fixing.",
  "btn.approve": "✅ Approve & submit",
  "btn.reject": "❌ Reject",
  "btn.fix": "✏️ Ask guest to fix",
  "btn.retry": "🔁 Retry",
  onlyHost: "Only the host can do this.",
  nothingSent: "OK, nothing was sent.",
  noLongerRegistered: "This guest is no longer registered.",

  registered: "✅ <b>{name}</b> is now registered with the immigration police. Enjoy your stay!\n\nLeaving early? Send /checkout.",
  "checkout.recorded": "✅ Your check-out has been recorded. Safe travels!",
  "rejected.checkin": "❌ Your host couldn't accept the registration for {name}. Please contact your host.",
  "rejected.checkout": "❌ Your host didn't record the early checkout. Please contact your host.",
  "fix.guest": "✏️ Your host asked you to check these details. Tap a field to fix it, then Submit:",
  remind:
    "⏰ You have {n} request(s) waiting:\n{lines}\n\nCheck-ins must be submitted by the end of the day after arrival. Send /pending to review.",
  "remind.checkout": "checkout",

  "err.dateFormat": "Please use the format DD/MM/YYYY, for example 25/12/1990.",
  "err.dateInvalid": "That date doesn't exist. Please check it (DD/MM/YYYY).",
  "err.timeFormat": "Please use 24-hour time HH:MM, for example 14:30.",
  "err.nameLength": "Please type your full name (2–100 characters).",
  "err.nameChars": "Please use letters only, exactly as printed on your passport.",
  "err.passport": "Passport number can only contain letters and digits (max 10).",
  "err.room": "Please type a room number (letters/digits, max 20).",
  "err.sex": "Please tap Male or Female.",
  "err.dobFuture": "Date of birth must be in the past.",
  "err.dobOld": "Please check the year of birth.",
  "err.checkinWindow": "Check-in must be today or yesterday. Please contact your host if you arrived earlier.",
  "err.checkinFuture": "Check-in time can't be in the future.",
  "err.checkoutBeforeIn": "Check-out must be after check-in.",
  "err.checkoutPast": "Check-out date is in the past.",
  "err.visaExpired": "Your visa / permitted stay must not be expired.",
  "err.missing": "Some details are missing. Please start over.",
  "err.day": "Please tap Today or Yesterday.",

  "status.submitting": "⏳ Submitting to KBTT…",
  "status.unknown": "❓ Outcome unknown",
  "status.needs_fix": "↩️ Sent back to the guest for fixing — waiting for their corrected version",
  "status.expired": "⌛ Expired — the filing window (arrival day + 1) has closed",
  "req.inProgress": "Already being submitted, please wait.",
  "req.unknownHelp":
    "I couldn't read KBTT's answer, so this <b>may or may not</b> have been filed. Check the KBTT portal first. " +
    "If it is there, tap <b>Already filed</b>; otherwise <b>Retry anyway</b>.",
  "req.checkoutNote": "ℹ️ KBTT records the check-out at the moment you approve.",
  "req.visaWarn": "⚠️ The visa expires before the planned check-out.",
  "btn.markFiled": "✅ Already filed in KBTT",
  "btn.retryAnyway": "🔁 Retry anyway",
  "btn.yesCheckout": "✅ Yes, check out now",
  "btn.everyone": "🚪 Everyone",
  "btn.revoke": "🗑 Revoke",
  "oc.confirm": "Check out <b>{name}</b> now? This is sent to KBTT immediately and recorded as of now.",
  "checkout.pick": "Who is leaving now?\n{names}\n\nTap a name, or <b>Everyone</b>.",
  "fix.notAllowed": "This request was already handled by your host, so it can't be changed anymore. Please contact your host.",
  "expired.guest":
    "⌛ The registration for {name} could not be submitted in time (it must be filed by the end of the day after arrival). Please contact your host.",
  "day.stale": "The date changed since those buttons were shown. Please pick again:",
  "reject.cannot": "Request #{id} can't be rejected now (already submitted, rejected or in progress).",
  "remind.closing": "⚠️ <b>window closes tonight</b>",
  "invites.none": "No active invite links.",
  "invites.item": "🔗 Room <b>{room}</b> — created {at}, {state}, {count}/{max} guests",
  "invites.unused": "not opened yet",
  "invites.opened": "opened",
  "invites.revoked": "🗑 Invite for room <b>{room}</b> revoked.",
  "cmd.invites": "Active invite links (revoke)",
  "cmd.checkin": "Register a guest",
  "cmd.checkout": "Tell your host you're leaving early",
  "cmd.cancel": "Cancel the current form",
  "cmd.language": "Change language",
  "cmd.help": "Help",
  "cmd.invite": "Create an invite link: /invite 101",
  "cmd.pending": "Requests waiting for approval",
  "cmd.active": "Guests currently registered",
  "cmd.reject": "Reject a request: /reject ID",
  "cmd.whoami": "Show your chat id",
};

export type Key = keyof typeof en;

const vi: Record<Key, string> = {
  "help.guest":
    "👋 Xin chào! Bot này giúp khai báo tạm trú của bạn với cơ quan công an xuất nhập cảnh, theo quy định bắt buộc đối với khách nước ngoài.\n\n" +
    "• Mở <b>đường link mời</b> mà chủ nhà gửi để bắt đầu.\n" +
    "• /checkin — khai báo một khách\n" +
    "• /checkout — báo chủ nhà bạn trả phòng sớm\n" +
    "• /cancel — hủy biểu mẫu đang điền\n" +
    "• /language — đổi ngôn ngữ",
  "help.owner":
    "<b>Lệnh dành cho chủ nhà</b>\n" +
    "/invite &lt;phòng&gt; — tạo link mời cho khách\n" +
    "/invites — link mời đang hiệu lực (thu hồi)\n" +
    "/checkin [phòng] — tự khai báo cho khách\n" +
    "/pending — yêu cầu đang chờ duyệt\n" +
    "/active — khách đang tạm trú (trả phòng từng người)\n" +
    "/checkout — giống /active\n" +
    "/reject &lt;mã&gt; — từ chối một yêu cầu\n" +
    "/language — đổi ngôn ngữ\n" +
    "/whoami — xem chat id của bạn\n\n" +
    "API: <code>{base}</code>",
  notConfigured: "Bot chưa được cấu hình. Chat id của bạn là <code>{chatId}</code> — hãy đặt làm OWNER_CHAT_ID.",
  whoami: "Chat id của bạn: <code>{chatId}</code>",
  typeText: "Vui lòng nhập câu trả lời bằng chữ.",
  cancelled: "Đã hủy. Chưa có gì được gửi đi.",
  "lang.choose": "Chọn ngôn ngữ:",
  "lang.set": "Đã chuyển sang Tiếng Việt 🇻🇳",

  "invite.usage": "Cách dùng: <code>/invite 101</code> (số phòng)",
  "invite.created":
    "🔗 Link mời cho phòng <b>{room}</b> (hiệu lực 48 giờ, dùng cho một tài khoản Telegram, tối đa {max} khách):\n\n{link}\n\nHãy chuyển link này cho khách.",
  "invite.invalid": "Link mời đã hết hạn hoặc không hợp lệ. Vui lòng xin chủ nhà link mới.",
  "invite.usedOther": "Link mời này đã được dùng bởi một tài khoản Telegram khác. Vui lòng xin chủ nhà link mới.",
  "invite.full": "Link mời này đã dùng hết lượt. Vui lòng xin chủ nhà link mới.",
  welcome:
    "👋 Chào mừng! Chủ nhà mời bạn khai báo tạm trú cho phòng <b>{room}</b>.\n\n" +
    "Theo pháp luật Việt Nam, mọi khách nước ngoài đều phải được khai báo tạm trú với công an. " +
    "Tôi sẽ hỏi vài thông tin trong hộ chiếu; chủ nhà sẽ kiểm tra trước khi gửi đi.\n\nGõ /cancel bất cứ lúc nào để dừng.",
  "checkin.needInvite": "Để khai báo, vui lòng mở link mời mà chủ nhà đã gửi. Nếu link hết hạn, hãy xin chủ nhà link mới.",

  "pending.none": "Không có yêu cầu nào đang chờ. ✅",
  "active.none": "Hiện không có khách nào được bot khai báo.",
  "active.item": "🏠 Phòng <b>{room}</b> — {name} ({qt} {passport})\nĐến {in} · đi {out}",
  "btn.checkoutNow": "🚪 Trả phòng ngay",
  "reject.usage": "Cách dùng: <code>/reject ABC123</code> (mã yêu cầu)",
  "reject.done": "Đã từ chối yêu cầu #{id}.",

  "checkout.none": "Tôi không thấy khai báo tạm trú nào của bạn. Nếu có nhầm lẫn, vui lòng liên hệ chủ nhà.",
  "checkout.confirm": "Bạn trả phòng bây giờ? Tôi sẽ báo chủ nhà làm thủ tục trả phòng cho:\n{names}",
  "checkout.room": "phòng",
  "btn.yesLeaving": "✅ Đúng, chúng tôi trả phòng",
  "btn.no": "✖️ Không",
  "checkout.sent": "📨 Đã báo chủ nhà rằng bạn trả phòng. Cảm ơn bạn đã lưu trú! 🙏",
  "checkout.noneShort": "Tôi không thấy khai báo tạm trú nào của bạn.",

  "prompt.name": "<b>Họ và tên</b> của khách, ghi đúng như trên hộ chiếu?",
  "prompt.nat": "<b>Quốc tịch</b>? Nhập tên quốc gia hoặc mã 3 chữ cái trên hộ chiếu (ví dụ <i>Hoa Kỳ</i>, <i>USA</i>, <i>Đức</i>).",
  "prompt.passport": "<b>Số hộ chiếu</b>?",
  "prompt.sex": "<b>Giới tính</b> theo hộ chiếu:",
  "prompt.dob": "<b>Ngày sinh</b>? (DD/MM/YYYY)",
  "prompt.inDay": "Bạn <b>nhận phòng</b> ngày nào?",
  "prompt.inTime": "Bạn đến lúc <b>mấy giờ</b>? (HH:MM, 24 giờ, ví dụ 14:30) — hoặc bấm <b>Bây giờ</b>.",
  "prompt.outDate": "Bạn dự kiến <b>trả phòng</b> ngày nào? (DD/MM/YYYY)",
  "prompt.visa": "<b>Thị thực / thời hạn tạm trú</b> có giá trị đến ngày nào? (DD/MM/YYYY — ngày hết hạn trên thị thực hoặc dấu nhập cảnh)",
  "prompt.room": "<b>Số phòng</b>?",

  "btn.male": "Nam",
  "btn.female": "Nữ",
  "btn.today": "Hôm nay ({d})",
  "btn.yesterday": "Hôm qua ({d})",
  "btn.now": "🕒 Bây giờ",
  "btn.room": "Phòng {room}",
  "btn.submit": "✅ Gửi chủ nhà",
  "btn.startOver": "🔄 Làm lại từ đầu",
  "btn.edit": "✏️ {field}",

  "nat.notFound": "Không tìm thấy quốc gia này. Hãy thử tên tiếng Anh, tiếng Việt hoặc mã 3 chữ cái trên hộ chiếu.",
  "nat.pick": "Chọn đúng quốc tịch:",
  "nat.vietnamese":
    "Biểu mẫu này dành cho khách <b>nước ngoài</b>. Công dân Việt Nam được khai báo lưu trú theo cách khác — vui lòng liên hệ chủ nhà. Nếu khách có quốc tịch khác, hãy nhập quốc gia đó.",
  "nat.selected": "Quốc tịch: <b>{name}</b>",
  "sex.selected": "Giới tính: <b>{sex}</b>",
  "day.selected": "Ngày nhận phòng: <b>{d}</b>",
  "yesterdayTypeTime": "Bạn chọn hôm qua, vui lòng nhập giờ đến (HH:MM).",
  "confirm.check": "Vui lòng kiểm tra thông tin:",
  "confirm.useButtons": "Vui lòng dùng các nút phía trên để gửi hoặc sửa.",
  "outBeforeIn": "Ngày trả phòng hiện đang trước ngày nhận phòng, vui lòng nhập lại.",
  "fixFirst": "⚠️ Vui lòng sửa các mục sau trước khi gửi:\n{list}",
  "submitted.guest":
    "📨 Đã gửi cho chủ nhà kiểm tra. Tôi sẽ nhắn bạn khi khai báo xong.\n\nĐi cùng người khác? Gửi /checkin để khai báo người tiếp theo.",
  "formExpired": "Biểu mẫu đã hết hạn. Vui lòng mở lại link mời.",

  "field.name": "Họ tên",
  "field.nat": "Quốc tịch",
  "field.passport": "Hộ chiếu",
  "field.sex": "Giới tính",
  "field.dob": "Ngày sinh",
  "field.inDay": "Nhận phòng",
  "field.outDate": "Trả phòng",
  "field.visa": "Thị thực",
  "field.room": "Phòng",

  "label.name": "Họ tên",
  "label.nat": "Quốc tịch",
  "label.passport": "Hộ chiếu",
  "label.sex": "Giới tính",
  "label.dob": "Ngày sinh",
  "label.in": "Nhận phòng",
  "label.out": "Trả phòng (dự kiến)",
  "label.visa": "Thời hạn tạm trú đến",
  "label.room": "Phòng",

  "status.pending": "⏳ Đang chờ bạn duyệt",
  "status.failed": "⚠️ Lần gửi gần nhất bị lỗi",
  "status.submitted": "✅ Đã gửi lên hệ thống KBTT",
  "status.rejected": "❌ Đã từ chối",
  "req.checkinTitle": "🛎 <b>Yêu cầu khai báo tạm trú</b> #{id}",
  "req.checkoutTitle": "🚪 <b>Yêu cầu trả phòng sớm</b> #{id}",
  "req.apiSaid": "Hệ thống trả về: <i>{msg}</i>",
  "req.expired": "Yêu cầu này đã hết hạn.",
  "req.fixSent": "↩️ Đã gửi lại cho khách để sửa.",
  "btn.approve": "✅ Duyệt & gửi",
  "btn.reject": "❌ Từ chối",
  "btn.fix": "✏️ Yêu cầu khách sửa",
  "btn.retry": "🔁 Thử lại",
  onlyHost: "Chỉ chủ nhà mới làm được việc này.",
  nothingSent: "OK, chưa có gì được gửi đi.",
  noLongerRegistered: "Khách này không còn trong danh sách tạm trú.",

  registered: "✅ <b>{name}</b> đã được khai báo tạm trú với công an. Chúc bạn lưu trú vui vẻ!\n\nTrả phòng sớm? Gửi /checkout.",
  "checkout.recorded": "✅ Đã ghi nhận trả phòng. Chúc bạn thượng lộ bình an!",
  "rejected.checkin": "❌ Chủ nhà chưa thể chấp nhận khai báo cho {name}. Vui lòng liên hệ chủ nhà.",
  "rejected.checkout": "❌ Chủ nhà chưa ghi nhận trả phòng sớm. Vui lòng liên hệ chủ nhà.",
  "fix.guest": "✏️ Chủ nhà nhờ bạn kiểm tra lại thông tin. Bấm vào mục cần sửa, sau đó bấm Gửi:",
  remind:
    "⏰ Bạn có {n} yêu cầu đang chờ:\n{lines}\n\nKhai báo phải được gửi trước hết ngày hôm sau kể từ ngày khách đến. Gửi /pending để xem.",
  "remind.checkout": "trả phòng",

  "err.dateFormat": "Vui lòng nhập theo định dạng DD/MM/YYYY, ví dụ 25/12/1990.",
  "err.dateInvalid": "Ngày này không tồn tại. Vui lòng kiểm tra lại (DD/MM/YYYY).",
  "err.timeFormat": "Vui lòng nhập giờ dạng 24 giờ HH:MM, ví dụ 14:30.",
  "err.nameLength": "Vui lòng nhập đầy đủ họ tên (2–100 ký tự).",
  "err.nameChars": "Chỉ dùng chữ cái, ghi đúng như trên hộ chiếu.",
  "err.passport": "Số hộ chiếu chỉ gồm chữ cái và chữ số (tối đa 10 ký tự).",
  "err.room": "Vui lòng nhập số phòng (chữ/số, tối đa 20 ký tự).",
  "err.sex": "Vui lòng bấm Nam hoặc Nữ.",
  "err.dobFuture": "Ngày sinh phải là ngày trong quá khứ.",
  "err.dobOld": "Vui lòng kiểm tra lại năm sinh.",
  "err.checkinWindow": "Ngày nhận phòng phải là hôm nay hoặc hôm qua. Nếu bạn đến sớm hơn, vui lòng liên hệ chủ nhà.",
  "err.checkinFuture": "Giờ nhận phòng không thể ở tương lai.",
  "err.checkoutBeforeIn": "Ngày trả phòng phải sau ngày nhận phòng.",
  "err.checkoutPast": "Ngày trả phòng đã qua.",
  "err.visaExpired": "Thị thực / thời hạn tạm trú không được hết hạn.",
  "err.missing": "Thiếu một số thông tin. Vui lòng làm lại từ đầu.",
  "err.day": "Vui lòng bấm Hôm nay hoặc Hôm qua.",

  "status.submitting": "⏳ Đang gửi lên KBTT…",
  "status.unknown": "❓ Chưa rõ kết quả",
  "status.needs_fix": "↩️ Đã gửi lại cho khách sửa — đang chờ khách gửi bản sửa",
  "status.expired": "⌛ Hết hạn — đã quá thời hạn khai báo (ngày đến + 1 ngày)",
  "req.inProgress": "Đang gửi, vui lòng chờ.",
  "req.unknownHelp":
    "Không đọc được phản hồi của KBTT, nên yêu cầu này <b>có thể đã hoặc chưa</b> được ghi nhận. Hãy kiểm tra trên cổng KBTT trước. " +
    "Nếu đã có, bấm <b>Đã có trên KBTT</b>; nếu chưa, bấm <b>Vẫn gửi lại</b>.",
  "req.checkoutNote": "ℹ️ KBTT ghi nhận giờ trả phòng tại thời điểm bạn duyệt.",
  "req.visaWarn": "⚠️ Thị thực hết hạn trước ngày dự kiến trả phòng.",
  "btn.markFiled": "✅ Đã có trên KBTT",
  "btn.retryAnyway": "🔁 Vẫn gửi lại",
  "btn.yesCheckout": "✅ Trả phòng ngay",
  "btn.everyone": "🚪 Tất cả",
  "btn.revoke": "🗑 Thu hồi",
  "oc.confirm": "Trả phòng cho <b>{name}</b> ngay bây giờ? Thông tin được gửi lên KBTT ngay và ghi nhận tại thời điểm này.",
  "checkout.pick": "Ai trả phòng bây giờ?\n{names}\n\nBấm vào tên, hoặc <b>Tất cả</b>.",
  "fix.notAllowed": "Yêu cầu này đã được chủ nhà xử lý nên không thể sửa nữa. Vui lòng liên hệ chủ nhà.",
  "expired.guest":
    "⌛ Không thể khai báo tạm trú cho {name} đúng hạn (phải khai báo trước hết ngày hôm sau ngày đến). Vui lòng liên hệ chủ nhà.",
  "day.stale": "Ngày đã thay đổi kể từ khi các nút được hiển thị. Vui lòng chọn lại:",
  "reject.cannot": "Không thể từ chối yêu cầu #{id} lúc này (đã gửi, đã từ chối hoặc đang gửi).",
  "remind.closing": "⚠️ <b>hết hạn khai báo tối nay</b>",
  "invites.none": "Không có link mời nào đang hiệu lực.",
  "invites.item": "🔗 Phòng <b>{room}</b> — tạo lúc {at}, {state}, {count}/{max} khách",
  "invites.unused": "chưa mở",
  "invites.opened": "đã mở",
  "invites.revoked": "🗑 Đã thu hồi link mời phòng <b>{room}</b>.",
  "cmd.invites": "Link mời đang hiệu lực (thu hồi)",
  "cmd.checkin": "Khai báo một khách",
  "cmd.checkout": "Báo chủ nhà trả phòng sớm",
  "cmd.cancel": "Hủy biểu mẫu đang điền",
  "cmd.language": "Đổi ngôn ngữ",
  "cmd.help": "Trợ giúp",
  "cmd.invite": "Tạo link mời: /invite 101",
  "cmd.pending": "Yêu cầu đang chờ duyệt",
  "cmd.active": "Khách đang tạm trú",
  "cmd.reject": "Từ chối yêu cầu: /reject MÃ",
  "cmd.whoami": "Xem chat id của bạn",
};

const DICT: Record<Lang, Record<Key, string>> = { en, vi };

export function t(lang: Lang, key: Key, params: Record<string, string | number> = {}): string {
  const s = DICT[lang]?.[key] ?? en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (m, p) => (p in params ? String(params[p]) : m));
}

/** Telegram's language_code -> our language. */
export function langFromCode(code?: string): Lang {
  return code?.toLowerCase().startsWith("vi") ? "vi" : "en";
}

export const isLang = (s: string): s is Lang => (LANGS as string[]).includes(s);
