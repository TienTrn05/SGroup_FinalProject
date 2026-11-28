# Hướng dẫn kiểm thử toàn bộ chức năng

Phạm vi: 38 endpoint của backend cùng các nhóm hàm hỗ trợ. Đối chiếu với [API_FLOW_VALIDATION.md](API_FLOW_VALIDATION.md) để hiểu validation và workflow. Các bảng dưới đây là kịch bản và kết quả mong đợi theo code ngày 29/11/2026, không phải báo cáo các ca đã chạy thành công.

## 1. Thế nào là một ca test đạt?

Mỗi ca cần đủ: điều kiện ban đầu → user/token → method/URL/body → HTTP status → nội dung response → trạng thái dữ liệu sau request. Sau thao tác ghi, gọi GET hoặc truy vấn database để xác nhận. Sau request lỗi, kiểm tra dữ liệu không bị ghi ngoài ý muốn.

Một response 200 không đủ chứng minh đúng nếu sai người sở hữu, sai lớp, sai điểm hoặc để lộ password hash. Test toàn bộ cần bao gồm thành công, validation, xác thực, phân quyền, tài nguyên không tồn tại, trạng thái nghiệp vụ và tác động dữ liệu liên quan.

## 2. Chuẩn bị môi trường

### 2.1. Chạy backend

Chạy từ thư mục gốc dự án bằng PowerShell:

```powershell
node --version
npm --version
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Lệnh trên chỉ sao chép khi chưa có `.env`. Nếu `node --version` báo chưa có phiên bản Node hoạt động, cấu hình Node trước khi tiếp tục. README yêu cầu Node 20 trở lên; có thể dùng Node 22 tương ứng cấu hình image của dự án.

Điền `.env` bằng cấu hình của **database test riêng**:

```dotenv
PORT=3000
NODE_ENV=development
DATABASE_URL=postgresql://test_user:test_password@localhost:5432/sgroup_test
JWT_SECRET=local-test-access-secret-at-least-32-bytes
JWT_REFRESH_SECRET=local-test-refresh-secret-at-least-32-bytes
JWT_EXPIRES_IN=300
JWT_REFRESH_EXPIRES_IN=604800
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_PUBLIC_URL=
```

`DATABASE_URL` được ưu tiên; nếu để trống có thể dùng `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`. Hai JWT secret phải khác nhau và dài ít nhất 32 byte; TTL phải là số nguyên dương. Chỉ cần điền R2 khi test ảnh.

Tạo database test, dùng pgAdmin Query Tool của database đó chạy lần lượt:

1. `src/migrations/000_initial_schema.sql`.
2. `src/migrations/001_assignments_submissions.sql`.

Hoặc nếu đã có `psql` và cấu hình kết nối local tương ứng:

```powershell
psql -h localhost -U test_user -d sgroup_test -v ON_ERROR_STOP=1 -f src/migrations/000_initial_schema.sql
psql -h localhost -U test_user -d sgroup_test -v ON_ERROR_STOP=1 -f src/migrations/001_assignments_submissions.sql
npm run db:seed
npm run dev
```

Không có migration runner và TypeORM không tự tạo bảng. Schema cũ không tự được nâng cấp bởi `CREATE TABLE IF NOT EXISTS`. Server phải log kết nối PostgreSQL thành công rồi mở port. `GET /` trả 404 vì không có health/root endpoint.

### 2.2. Tài khoản và dữ liệu mẫu

Seed mặc định dùng password `SamplePassword123!` cho tài khoản mới:

| Tài khoản | Role | Dùng để test |
|---|---|---|
| `admin.demo@example.com` | ADMIN | User, class, enrollment |
| `mentor.demo@example.com` | MEMBER | Mentor của hai lớp demo |
| `member1.demo@example.com` | MEMBER | Học viên lớp Node.js |
| `member2.demo@example.com` | MEMBER | Học viên cả hai lớp |
| `member3.demo@example.com` | MEMBER | Học viên PostgreSQL; người ngoài lớp Node.js |

Seed tạo lớp `Demo - Node.js Fundamentals` và `Demo - PostgreSQL Fundamentals`, mỗi lớp 3 lesson và một assignment. Lesson đầu của mỗi học viên trong lớp đã hoàn thành; học viên đầu tiên của mỗi lớp đã có bài nộp mẫu. Vì vậy không dùng assignment mẫu để kỳ vọng POST bài mới của member1 luôn trả 201.

Seed dùng lại tài khoản hiện có, không reset password/role/profile và không dọn dữ liệu cũ. Không giả định ID bắt đầu từ 1. Dùng API để lấy ID thực tế.

### 2.3. Bộ dữ liệu riêng cho mỗi lượt test

Tạo lớp mới có tên `QA-<timestamp>` bằng Admin, gán mentor demo; thêm member1 và member2, giữ member3 ngoài lớp. Tạo thêm một user MEMBER tạm bằng Admin để test sửa/xóa user và làm mentor khác khi cần. Dùng lớp phụ `QA-empty-<timestamp>` cho ca lớp chưa có bài học.

| Biến | Nguồn |
|---|---|
| `baseUrl` | `http://localhost:3000` hoặc URL môi trường test |
| `adminAccessToken`, `adminId` | Login Admin |
| `mentorAccessToken`, `mentorId` | Login mentor |
| `memberAccessToken`, `memberId` | Login member1 |
| `member2AccessToken`, `member2Id` | Login member2, tự thêm biến khi test hai chủ bài |
| `outsiderAccessToken`, `outsiderId` | Login member3, tự thêm biến |
| `classId`, `lessonId`, `assignmentId`, `submissionId` | Response tạo tài nguyên QA |
| `userId`, `imageId`, `uploadUserId` | User tạm / upload; giữ riêng với ID user demo |
| `missingId` | ID trong khoảng hợp lệ nhưng đã xác nhận không tồn tại trong database test |

## 3. Dùng Postman đúng cách

Import [collection đầy đủ](postman/SGroup-Learning-Platform.postman_collection.json). Collection gồm request cho tất cả endpoint, một số request login bổ sung, script lưu token/ID và assertion cho response thành công. [Collection Assignment/Submission](postman/SGroup-Assignments-Submissions.postman_collection.json) phù hợp khi chỉ test nhóm bài tập.

1. Đặt `baseUrl` trong collection variables; dùng Postman Desktop hoặc Desktop Agent nếu gọi localhost từ Postman Web.
2. Login từng tài khoản để script lưu access token và ID tương ứng. Refresh token nằm trong HttpOnly cookie do cookie jar quản lý; không lưu vào collection variables. Login mới thay refresh cookie cùng host/path. Login lại đúng tài khoản trước refresh/logout; dùng hai cookie jar/client độc lập khi test hai session đồng thời.
3. Kiểm tra Authorization của từng request: `Bearer {{adminAccessToken}}`, `{{mentorAccessToken}}`, `{{memberAccessToken}}` hoặc token người ngoài theo ca test.
4. Với request dùng `{{accessToken}}`, phải biết token đang trỏ đến ai. Các request login có thể ghi đè biến này. Khi cần, đặt rõ token theo role trong bản sao request.
5. Tạo dữ liệu QA mới; bảo đảm `classId` trỏ lớp QA và `assignmentId` trỏ assignment vừa tạo trước khi nộp bài.
6. JSON dùng Body → raw → JSON. Upload dùng Body → form-data → File; để Postman tự tạo Content-Type và boundary.
7. Clone request để làm ca lỗi, sửa assertion HTTP status theo ca đó; script gốc đang kỳ vọng thành công nên không dùng nguyên trạng cho ca lỗi.

**Không chạy toàn collection theo thứ tự hiển thị hiện tại để kết luận end-to-end đạt.** Một số request DELETE nằm trước các request cần dùng dữ liệu; Logout cũng xuất hiện sớm. Chọn request và sắp thứ tự Runner theo mục 4; chạy thủ công các ca lỗi và ảnh khi cần chọn file local.

Nếu dùng collection riêng Assignment/Submission, script `Get my classes` chọn lớp đầu tiên; phải xác nhận người đang đăng nhập thật sự là mentor của lớp đó. Không chạy Delete assignment trước Submit/Review.

Kiểm tra response login có `Set-Cookie: refreshToken=...; Path=/auth; HttpOnly; SameSite=Strict`, Max-Age bằng TTL refresh; JSON không có refreshToken. Production thêm `Secure` nên phải dùng HTTPS. Refresh/logout không body hoặc `{}`; bật cookie jar để Postman gửi cookie. Logout thành công phải có Set-Cookie xóa cùng tên/path. Frontend browser dùng `credentials: "include"`; API hiện chưa cấu hình CORS cho frontend khác origin.

### Assertion mẫu cho ca thành công

Thêm vào Scripts → Post-response của request tạo assignment; các request khác đổi status và field theo bảng test:

```javascript
pm.test("HTTP 201", () => pm.response.to.have.status(201));
const payload = pm.response.json();
pm.test("Tạo đúng assignment", () => {
  pm.expect(payload.success).to.eql(true);
  pm.expect(Number(payload.data.id)).to.be.above(0);
  pm.expect(Number(payload.data.class_id))
    .to.eql(Number(pm.collectionVariables.get("classId")));
  pm.expect(Number(payload.data.maximum_score)).to.eql(100);
});
if (pm.response.code === 201 && payload.success) {
  pm.collectionVariables.set("assignmentId", String(payload.data.id));
}
```

### Assertion mẫu cho validation thất bại

```javascript
pm.test("HTTP 400", () => pm.response.to.have.status(400));
const payload = pm.response.json();
pm.test("Đúng lỗi validation", () => {
  pm.expect(payload.success).to.eql(false);
  pm.expect(payload.message).to.eql("Validation failed");
  pm.expect(payload.errors).to.be.an("array").that.is.not.empty;
  pm.expect(payload.errors.some(error => error.field === "email")).to.eql(true);
  payload.errors.forEach(error => {
    pm.expect(error).not.to.have.property("value");
  });
});
```

Đổi `email` thành field đang test. Lỗi nghiệp vụ như quá deadline hoặc thiếu nội dung bài nộp có thể không có `errors`; kiểm tra status và message tương ứng. Sau request lỗi vẫn cần kiểm tra bản ghi không đổi.

## 4. Thứ tự chạy một workflow đầy đủ

Trong các JSON dưới đây, thay `<mentorId>` / `<memberId>` bằng **số ID thực tế**, hoặc dùng biến Postman phù hợp.

| Bước | User và request | Input / thao tác | Kết quả cần kiểm tra |
|---|---|---|---|
| 1 | Public: `POST /auth/register` | `{"name":"QA Member","email":"qa.<timestamp>@example.com","password":"SamplePassword123!"}` | 201; role MEMBER; không có password/hash/token |
| 2 | Public: `POST /auth/login` | Login Admin, mentor, member1, member2, member3 bằng email/password mẫu | 200 từng lần; lưu access token/ID riêng; refresh token ở HttpOnly cookie, không trong JSON |
| 3 | Mỗi user: `GET /auth/me` | Bearer token tương ứng | 200; ID/email đúng user; không có hash |
| 4 | Cookie: `POST /auth/refresh` | Login lại member1 để cookie jar chứa đúng session, rồi POST không body hoặc `{}` | 200; có accessToken mới; dùng được cho `/auth/me`; không gia hạn cookie |
| 5 | Admin: `POST /users` | Tạo user tạm với name/email/password, role MEMBER | 201; lưu userId |
| 6 | Admin: `GET /users`, `GET /users/:id` | Dùng ID user tạm | 200; dữ liệu khớp; không lộ hash |
| 7 | Admin: `PATCH /users/:id` | `{"name":"QA Updated","password":"ChangedPassword123!"}` | 200; GET tên mới; login mật khẩu cũ 401, mới 200 |
| 8 | Admin: `POST /classes` | `{"name":"QA-<timestamp>","mentor_id":<mentorId>,"start_date":"2026-12-01","end_date":"2026-12-31"}` | 201; lưu classId |
| 9 | Admin/mentor: `GET /classes`, `GET /classes/:classId` | Kiểm tra lớp QA | 200; thấy lớp; member1 chưa enrollment không thấy trong list và GET detail 403 |
| 10 | Admin: `PATCH /classes/:classId` | `{"description":"Lớp dùng kiểm thử"}` | 200; các field khác giữ nguyên |
| 11 | Admin: `POST /classes/:classId/members` | Lần lượt `{"memberId":<member1Id>}` và member2 | 201 mỗi lần; lưu enrollment |
| 12 | Admin/mentor: `GET /classes/:classId/members` | Sau khi thêm hai học viên | 200; có đúng hai user; member1 xem lớp QA được |
| 13 | Member1: `GET /classes/:classId/progress` | Khi chưa tạo lesson | 200; total=0, completed=0, progress=0 |
| 14 | Mentor: `POST /classes/:classId/lessons` | `{"title":"HTTP API","content":"Bài học QA","order_index":1}`; thêm lesson thứ 2 và 3 | 201 mỗi lần; created_by là mentor; lưu lessonId thứ nhất |
| 15 | Mentor/member1: `GET /classes/:classId/lessons`, `GET /lessons/:lessonId` | Xem list và detail | 200; đúng lớp; list order tăng dần |
| 16 | Mentor: `PATCH /lessons/:lessonId` | `{"title":"HTTP API Updated"}` | 200; GET title mới, content/order cũ còn |
| 17 | Member1: `POST /lessons/:lessonId/complete` | `{}`, gọi hai lần | 200 cả hai; chỉ một progress; completed_at không đổi |
| 18 | Member1: `GET /classes/:classId/progress` | Ba lesson, một đã hoàn thành | 200; total=3, completed=1, progress=33.33; member2 vẫn 0 |
| 19 | Mentor: `POST /classes/:classId/assignments` | Body ở dưới, deadline tương lai | 201; lưu assignmentId; maximum_score=100 |
| 20 | Mentor/member1: `GET /classes/:classId/assignments`, `GET /assignments/:assignmentId` | Xem assignment vừa tạo | 200; dữ liệu đúng lớp |
| 21 | Mentor: `PATCH /assignments/:assignmentId` | `{"description":"Nộp API và tài liệu"}` | 200; GET thấy thay đổi |
| 22 | Member1: `GET /assignments/:assignmentId/submissions/me` | Chưa nộp | 404 |
| 23 | Member1: `POST /assignments/:assignmentId/submissions` | `{"content":"Bài làm QA","repository_url":"https://github.com/example/qa-project"}` | 201; lưu submissionId; member_id là member1; score/reviewed_at null |
| 24 | Member1: `GET /assignments/:assignmentId/submissions/me` | Sau khi nộp | 200; chính bài vừa tạo |
| 25 | Member1: `PATCH /submissions/:submissionId` | `{"content":"Bản sửa QA"}` | 200; URL giữ nguyên; submitted_at được cập nhật |
| 26 | Mentor: `GET /assignments/:assignmentId/submissions` | Xem danh sách bài | 200; có bài member1, đúng nội dung đã sửa |
| 27 | Mentor: `PATCH /submissions/:submissionId/review` | `{"score":85,"feedback":"Đạt yêu cầu"}` | 200; score=85; reviewed_by=mentorId; reviewed_at có giá trị |
| 28 | Member1: `GET /assignments/:assignmentId/submissions/me` | Xem kết quả | 200; điểm/feedback khớp; PATCH tiếp trả 409 |
| 29 | Public hiện tại: upload single/multiple rồi DELETE ảnh | Theo mục 7, dùng user tạm | 201/201/200; xác nhận cả DB và object R2 |
| 30 | Admin: `DELETE /classes/:classId/members/:memberId` | Xóa member1 sau khi kiểm tra bài/tiến độ | 200; member1 mất quyền; progress/submission vẫn còn trong DB |
| 31 | Admin: thêm lại member1 | POST enrollment như bước 11 | 201; member1 đọc lại bài nộp/tiến độ cũ được |
| 32 | Mentor: `DELETE /lessons/:lessonId` | Xóa lesson đã hoàn thành | 200; GET lesson 404; progress của lesson bị xóa |
| 33 | Mentor: `DELETE /assignments/:assignmentId` | Sau khi đã test review | 200; GET assignment 404; submission cascade bị xóa |
| 34 | Admin: `DELETE /classes/:classId` | Xóa lớp QA và lesson còn lại | 200; GET class 404; dữ liệu con của lớp không còn |
| 35 | Admin: `DELETE /users/:id` | User tạm đã dọn ảnh/dữ liệu RESTRICT | 200; GET user 404 |
| 36 | Cookie: `POST /auth/logout` | Cookie jar của session test, không body hoặc `{}`; đặt cuối luồng | 200, không data; cookie bị xóa; refresh và API quản trị bị chặn ngay; access token cũ còn dùng cho API thông thường đến hết hạn |

Body tạo assignment cho bước 19:

```json
{
  "title": "QA REST API",
  "description": "Xây dựng API và viết test",
  "deadline": "{{assignmentDeadline}}",
  "maximum_score": 100
}
```

Pre-request Script để deadline luôn ở tương lai, không phụ thuộc ngày chạy:

```javascript
pm.variables.set("assignmentDeadline", new Date(Date.now() + 7 * 86400000).toISOString());
```

Workflow trên chạm đủ 38 endpoint. Chỉ thực hiện các bước xóa và logout sau khi hoàn thành các ca lỗi dùng cùng tài nguyên ở mục 5–7.

## 5. Bộ ca lỗi dùng chung

Dùng token có quyền và resource đang tồn tại khi test validation để request thực sự đi đến validator. Mỗi lần chỉ thay đổi một điều kiện, trừ khi đang kiểm tra thứ tự middleware.

| ID | Ca test | Kỳ vọng |
|---|---|---|
| G01 | Bỏ Authorization ở mỗi route bảo vệ | 401; không ghi dữ liệu |
| G02 | Dùng `Basic ...`, `Bearer` thiếu token, token hỏng/chỉnh payload | 401 |
| G03 | Dùng refresh token trong Bearer thay cho access token | 401 |
| G04 | Access token hết hạn / session đã logout | Token hết hạn → 401; session đã logout → refresh/API quản trị 401, API thông thường còn chấp nhận token đến hết hạn |
| G05 | MEMBER gọi GET/POST/PATCH/DELETE `/users` hoặc route class/enrollment chỉ cho Admin | 403, dù body khác đang sai |
| G06 | ID bằng `0`, `-1`, `1.5`, `abc`, `2147483648` | 400 với token qua được quyền route |
| G07 | ID hợp lệ nhưng đã xác nhận không tồn tại | 404 trên endpoint tìm resource; list `/users` và `/classes` không có ID nên không áp dụng |
| G08 | JSON sai cú pháp, ví dụ `{"name":` với Content-Type JSON | 400, message `Invalid JSON body` trước authentication |
| G09 | Body `[]`, thêm field lạ vào API tạo/sửa có whitelist | 400 |
| G10 | PATCH `{}` ở user/class/lesson/assignment/submission | 400; không thay đổi updated_at/dữ liệu |
| G11 | Thiếu field bắt buộc, sai kiểu object/array/boolean, null ở field bắt buộc | 400; test từng field theo bảng validation |
| G12 | GET endpoint không tồn tại | 404, `success:false` |
| G13 | Gây lỗi phụ thuộc bằng mock trong unit/integration | 500, không trả stack trace/SQL/secret; không làm hỏng database thật |
| G14 | Gửi chuỗi giống SQL vào name/content; ID như `1 OR 1=1` | Chuỗi được xử lý như dữ liệu nếu hợp lệ; ID 400; không mở rộng kết quả hoặc đổi bản ghi khác |

Không dùng mặc định mọi trường hợp lỗi đều có `errors`. Với request không có token nhưng JSON bị hỏng, kỳ vọng 400 theo G08, không phải 401 theo G01.

## 6. Ca test chi tiết theo từng nhóm

### 6.1. Authentication và user

| ID | Thao tác / dữ liệu | Kỳ vọng và kiểm tra sau request |
|---|---|---|
| A01 | Register tên 2/100 ký tự; password 8/128 ký tự | 201; thử tên 1/101 hoặc password 7/129 → 400 |
| A02 | Register email có khoảng trắng hai đầu/chữ hoa | 201; DB và response email trim, lowercase; name cũng trim |
| A03 | Register lại email vừa tạo, kể cả đổi hoa thường | 409; chỉ một tài khoản |
| A04 | Register thêm `role:"ADMIN"` hoặc `password_hash` | 400; không tạo tài khoản đặc quyền |
| A05 | Login email chưa tồn tại / password sai nhưng dài hợp lệ | 401 cùng message `Invalid email or password` |
| A06 | Login thiếu field / password quá ngắn | 400 tại validation |
| A07 | Refresh với cookie hợp lệ, không body hoặc `{}` | 200; chỉ có accessToken mới; không gửi Set-Cookie gia hạn; cookie cũ vẫn dùng được khi session còn hiệu lực |
| A08 | Đặt access token vào refresh cookie, cookie JWT bị sửa hoặc hết hạn | 401 |
| A09 | Refresh/logout thiếu cookie hoặc cookie rỗng; gửi refreshToken/field lạ trong body | Thiếu/rỗng cookie → 401; body có field hoặc array → 400, kể cả có cookie hợp lệ |
| A10 | Login hai lần với hai client/cookie jar độc lập, logout session thứ nhất | Session thứ nhất: refresh/API quản trị 401, me vẫn 200 khi user tồn tại và token còn hạn; hết hạn token → 401; session thứ hai vẫn hoạt động |
| A11 | Logout gửi lại cookie gốc hợp lệ, chưa hết hạn; sau đó gọi không cookie | Replay cookie gốc → 200 idempotent; browser đã xóa cookie → 401; me còn dùng được đến hết hạn access token |
| A12 | Xóa user tạm sau khi login | me/refresh/API quản trị 401; session bị cascade; JWT cũ vẫn qua bước xác thực API thông thường đến hết hạn |
| A13 | Admin đổi role user tạm MEMBER → ADMIN hoặc ADMIN → MEMBER rồi gọi API bằng token cũ | API quản trị dùng quyền hiện tại ngay; API thông thường dùng role trong token cũ; refresh lấy role mới nhất; đổi lại để cleanup |
| A14 | Admin đổi password user tạm | Password cũ login 401, mới 200; session trước đó hiện vẫn hoạt động, ghi nhận hành vi này |
| U01 | Admin tạo role MEMBER, role ADMIN, không gửi role | 201; mặc định MEMBER; dùng user tạm cho cả ba ca |
| U02 | Role `MENTOR`, `member`, null | 400 |
| U03 | PATCH cùng email của chính user | 200; PATCH email của user khác → 409 |
| U04 | PATCH từng field name/email/password/role độc lập | 200; field không gửi không bị xóa; password mới được hash |
| U05 | GET/PATCH/DELETE user không tồn tại | 404 |
| U06 | DELETE user tạm đã được enrollment hoặc tạo lesson | 409; user và dữ liệu liên quan còn nguyên |
| U07 | Xem mọi response user, gồm list/create/update/delete/login/me | Không có password/password_hash; DB không lưu plaintext |

### 6.2. Class và enrollment

| ID | Thao tác / dữ liệu | Kỳ vọng và kiểm tra sau request |
|---|---|---|
| C01 | Tạo lớp chỉ có name | 201; các field tùy chọn null |
| C02 | Name chỉ khoảng trắng / dài 256 ký tự | 400; name 1/255 ký tự hợp lệ |
| C03 | Ngày `2026-02-30`, `2026-2-01`, `0000-01-01` | 400; ngày lịch hợp lệ như `2028-02-29` được chấp nhận |
| C04 | start_date sau end_date | 400; bằng nhau hợp lệ |
| C05 | PATCH chỉ start_date vượt end_date đã lưu; PATCH end_date trước start_date đã lưu | 400 cả hai; dữ liệu cũ không đổi |
| C06 | PATCH description/start_date/end_date/mentor_id thành null | 200; field tương ứng được xóa giá trị |
| C07 | Gán mentor ID không tồn tại | 404; gán user MEMBER hoặc ADMIN tồn tại đều được |
| C08 | Member1 trước và sau enrollment gọi list/detail lớp QA | Trước: list không có lớp, detail 403; sau: list có lớp, detail 200 |
| C09 | Mentor lớp A truy cập lớp B mà mình không mentor/chưa enrollment | List không có lớp B; detail 403 |
| C10 | Admin đổi mentor lớp QA sang user tạm | Mentor cũ mất quyền quản lý; mentor mới có quyền; khôi phục trước ca khác |
| M01 | Add memberId là số nguyên hoặc string số nguyên | 201 khi enrollment chưa tồn tại; không test hai dạng trên cùng một cặp mà kỳ vọng cả hai 201 |
| M02 | Add cùng member vào cùng lớp lần nữa | 409; DB chỉ một enrollment |
| M03 | Add member ID không tồn tại / class không tồn tại | 404 |
| M04 | Add user role ADMIN | 400; không tạo enrollment |
| M05 | Member trong lớp gọi GET members | 403; mentor đúng lớp/Admin 200; mentor lớp khác 403 |
| M06 | Mentor gọi POST hoặc DELETE membership | 403 vì chỉ Admin được thay đổi |
| M07 | Remove enrollment không tồn tại hoặc remove lần hai | 404 |
| M08 | Remove học viên đã có progress/submission rồi thêm lại | Khi remove: dữ liệu cũ vẫn tồn tại, học viên mất quyền; thêm lại: truy cập được dữ liệu cũ |

### 6.3. Lesson và progress

| ID | Thao tác / dữ liệu | Kỳ vọng và kiểm tra sau request |
|---|---|---|
| L01 | Mentor tạo lesson với title 1/255 ký tự và order_index 1 | 201; title trim; content có thể null |
| L02 | Thiếu title/order_index; title trắng; order 0/âm/thập phân/vượt integer | 400 |
| L03 | Tạo/sửa order trùng trong cùng lớp | 409; order cũ giữ nguyên khi PATCH lỗi |
| L04 | Dùng cùng order ở hai lớp khác nhau có đúng mentor | 201 |
| L05 | Gửi thêm class_id hoặc created_by | 400; không chuyển lesson sang lớp khác hoặc giả người tạo |
| L06 | Member trong lớp / người ngoài / mentor lớp khác POST/PATCH/DELETE lesson | 403; body phải hợp lệ để tới service |
| L07 | Người ngoài GET list/detail lesson | 403; Admin không được gán mentor cũng 403 |
| L08 | PATCH content thành null | 200; title/order không đổi |
| P01 | Complete với `{}` hoặc không body | 200; member_id lấy từ token |
| P02 | Complete gửi `member_id`, `completed_at` hoặc field khác | 400 |
| P03 | Complete cùng lesson nhiều lần, gồm request đồng thời | 200; một dòng progress, completed_at ban đầu giữ nguyên |
| P04 | Người ngoài/Admin không enrollment/mentor chỉ được gán nhưng chưa enrollment gọi complete/progress | 403 |
| P05 | Lớp 0 lesson / 3 lesson hoàn thành 1 / hoàn thành cả 3 | Tiến độ 0 / 33.33 / 100; số đếm đúng |
| P06 | Hai member hoàn thành các lesson khác nhau | Mỗi người chỉ thấy tiến độ của chính mình |
| P07 | Xóa lesson đã có progress | 200; dòng progress tương ứng bị xóa; total/completed cập nhật đúng |

### 6.4. Assignment, submission và review

| ID | Thao tác / dữ liệu | Kỳ vọng và kiểm tra sau request |
|---|---|---|
| AS01 | maximum_score bằng 0.01/999.99; dạng string `"100"` | 201; string được chuyển số trước khi ghi |
| AS02 | maximum_score bằng 0/âm/1000/rỗng/boolean | 400 |
| AS03 | deadline null hoặc ngày quá khứ hợp lệ | Tạo assignment 201; null không giới hạn; quá khứ chặn nộp bài 409 |
| AS04 | deadline sai định dạng / ngày không tồn tại | 400; dùng datetime ISO có `T` và `Z` cho ca hợp lệ |
| AS05 | Member/người ngoài/Admin không phải mentor tạo/sửa/xóa assignment | 403 |
| AS06 | Người ngoài đọc assignment/list | 403; member trong lớp/mentor đúng lớp 200 |
| S01 | Nộp chỉ content / chỉ repository_url / cả hai | 201 trên các assignment hoặc member khác nhau; ID chủ bài đúng token |
| S02 | `{}`, `{"content":"   "}`, cả content và URL null | 400; lỗi có thể đến từ validator hoặc service |
| S03 | URL không protocol, FTP, dài hơn 500 ký tự | 400; URL HTTP/HTTPS hợp lệ được chấp nhận |
| S04 | Gửi member_id, score, feedback hoặc assignment_id vào body nộp/sửa bài | 400 |
| S05 | Cùng member POST lại cùng assignment trước deadline | 409; không ghi đè bài cũ |
| S06 | Member2 nộp bài riêng cho assignment member1 đã nộp | 201; GET me của mỗi người trả đúng bài riêng |
| S07 | Người ngoài lớp / mentor chưa enrollment nộp bài | 403 |
| S08 | Mentor đặt deadline về quá khứ rồi member nộp bài mới | 409; không tạo dòng submission |
| S09 | Bài chưa chấm, deadline quá khứ, member PATCH bài của mình | 409; nội dung/submitted_at không đổi |
| S10 | Member2 PATCH submission của member1 | 403; bài member1 không đổi |
| S11 | PATCH chỉ content hoặc URL trước deadline, chưa chấm | 200; field còn lại giữ nguyên; submitted_at cập nhật |
| S12 | PATCH content=null khi URL còn hợp lệ | 200; PATCH xóa nốt URL khiến cả hai rỗng → 400 |
| S13 | Member chưa nộp gọi GET me với assignment có quyền | 404 |
| S14 | Member gọi GET toàn bộ submissions của assignment | 403; mentor đúng lớp 200 |
| R01 | Review score=0 và score=maximum_score | 200; lưu đúng điểm; score=0 vẫn khóa việc học viên sửa bài |
| R02 | Score âm / trên 999.99 | 400 tại middleware |
| R03 | Score lớn hơn maximum_score nhưng không quá 999.99 | 400 tại service; bản chấm cũ không đổi |
| R04 | Thiếu score, score null/boolean/rỗng, feedback không phải string/null | 400 |
| R05 | Member/mentor lớp khác/Admin không được gán mentor review | 403; reviewed_by không bị giả mạo |
| R06 | Mentor review sau deadline | 200; deadline không chặn review |
| R07 | Member PATCH bài đã chấm | 409; score/content/reviewed_at không đổi |
| R08 | Mentor chấm lại bài đã chấm | 200; score/feedback/reviewed_at cập nhật; bỏ feedback thì mặc định null |
| R09 | Mentor hạ maximum_score thấp hơn điểm đã chấm | Hiện PATCH assignment vẫn 200, điểm cũ giữ nguyên; ghi nhận khoảng trống nghiệp vụ |

Với ca deadline, tạo thời điểm cách hiện tại ít nhất vài phút, kiểm tra timezone của Node/database và đọc lại deadline sau khi lưu. Không dùng request mạng để khẳng định hành vi tại đúng mili giây bằng deadline; kiểm tra biên đó bằng mock clock trong unit test.

### 6.5. Tình huống đồng thời

Chạy hai request cùng lúc bằng hai tab hoặc script riêng trên dữ liệu QA mới:

| Ca | Kỳ vọng |
|---|---|
| Hai request add cùng enrollment | Một 201, một 409; một dòng database |
| Hai request tạo cùng lesson order trong một lớp | Một 201, một 409; một lesson cho order đó |
| Hai request nộp bài cùng member/assignment | Một 201, một 409; một submission |
| Hai request complete cùng lesson/member | Cả hai 200; một progress |
| Review đồng thời với sửa bài; đổi deadline đồng thời với nộp | Kiểm tra dữ liệu cuối và ghi nhận race nếu xảy ra; code chưa có transaction/lock bao trọn các kiểm tra này |

## 7. Kiểm thử ảnh và lỗi R2

Điền cấu hình R2 cho bucket test; dùng user tạm còn tồn tại. Chọn file local trong Postman, mỗi dòng phải chọn type **File**, không phải Text.

| ID | Request / thao tác | Kỳ vọng |
|---|---|---|
| I01 | `POST /upload/users/:id/image`, một file field `image` | 201; data là object có id/userId/key/url; DB có một dòng đúng user; R2 có object |
| I02 | `POST /upload/users/:id/images`, 1 hoặc 5 file field `images` | 201; data là array đúng số lượng; kiểm tra từng ID/URL/object |
| I03 | Thử JPEG/PNG/WebP/GIF hợp lệ | 201; metadata ContentType đúng |
| I04 | Không file / sai field `file` / quá một file ở single / 6 file ở multiple | 400; không có dòng ảnh hoặc object mới |
| I05 | Một file lớn hơn 5 × 1024 × 1024 byte | 400; message giới hạn 5 MB |
| I06 | File có MIME PDF/TXT/SVG | 400 |
| I07 | ID user sai định dạng | 400 trước Multer |
| I08 | User ID hợp lệ nhưng không tồn tại, gửi file hợp lệ | 404; không upload R2 |
| I09 | `DELETE /upload/users/:id/images/:imageId` đúng user/ảnh | 200; dòng DB và object R2 không còn |
| I10 | Xóa ảnh với user ID khác / imageId không tồn tại / xóa lại | 404; không xóa ảnh của user khác |
| I11 | Mock lỗi xóa R2 | 502; dòng DB được giữ |
| I12 | Mock một PUT thất bại trong upload nhiều file | Lỗi đi tới 500 hiện tại; thử cleanup các PUT thành công; không INSERT ảnh |
| I13 | Mock INSERT ảnh lỗi sau PUT thành công | 500; gọi cleanup cho tất cả object vừa upload |
| I14 | Mock cleanup R2 thất bại | Request gốc vẫn lỗi; kiểm kê object còn sót, không mặc định cleanup luôn thành công |
| I15 | Bỏ Authorization ở single/multiple/delete ảnh | Hiện vẫn thành công nếu input và phụ thuộc hợp lệ; ghi nhận thiếu authentication/authorization |
| I16 | Nội dung không phải ảnh nhưng khai báo MIME image/png | Có thể được chấp nhận hiện tại; ghi nhận MIME chưa xác minh nội dung file |

Không tạo hỏng kết nối hoặc đổi quyền bucket dùng chung để test lỗi. Các ca I11–I14 phù hợp unit test/mock client R2 hoặc môi trường integration riêng.

Collection chỉ giữ một `imageId` ở một số response; khi upload nhiều file, lưu toàn bộ ID để dọn hết. Xóa user chỉ cascade dòng DB ảnh, không xóa object R2; nên xóa ảnh qua API trước khi xóa user tạm.

## 8. Đối chiếu database và dọn dữ liệu

Các truy vấn dưới đây chạy trên database test trong pgAdmin. Thay ID `123` bằng ID của đúng tài nguyên QA; không giả định mọi bảng dùng cùng ID.

```sql
-- Không có hơn một dòng cho một cặp đã có unique constraint.
SELECT class_id, member_id, COUNT(*)
FROM class_members GROUP BY class_id, member_id HAVING COUNT(*) > 1;
SELECT class_id, order_index, COUNT(*)
FROM lessons GROUP BY class_id, order_index HAVING COUNT(*) > 1;
SELECT lesson_id, member_id, COUNT(*)
FROM lesson_progress GROUP BY lesson_id, member_id HAVING COUNT(*) > 1;
SELECT assignment_id, member_id, COUNT(*)
FROM submissions GROUP BY assignment_id, member_id HAVING COUNT(*) > 1;

-- User ID đang test: chỉ kiểm tra định dạng hash, không xuất toàn bộ hash.
SELECT id, email, role, password_hash LIKE 'scrypt$32768$8$1$%' AS uses_scrypt
FROM users WHERE id = 123;

-- Session của user ID đang test.
SELECT user_id, expires_at, revoked_at
FROM auth_sessions WHERE user_id = 123;

-- Submission ID đang test.
SELECT id, assignment_id, member_id, content, repository_url,
       submitted_at, score, feedback, reviewed_at, reviewed_by
FROM submissions WHERE id = 123;

-- Class ID đang test: xác nhận dữ liệu con trước/sau DELETE class.
SELECT * FROM class_members WHERE class_id = 123;
SELECT * FROM lessons WHERE class_id = 123;
SELECT * FROM assignments WHERE class_id = 123;
```

Trước DELETE lesson/assignment/class, lưu ID con rồi truy vấn lại trực tiếp `lesson_progress`/`submissions` bằng các ID đó để xác minh cascade. Truy vấn JOIN với bảng cha đã xóa không đủ chứng minh dòng con đã được xóa.

Sau ca lỗi, so sánh snapshot các field quan trọng trước/sau; không chỉ so số dòng. Sau remove enrollment, cần kiểm tra progress/submission bằng ID đã lưu vì dữ liệu vẫn được giữ.

Thứ tự cleanup: xóa từng ảnh qua API → xóa assignment/lesson hoặc lớp QA → xóa user tạm còn dữ liệu RESTRICT → logout session test. Dùng ID tạo trong lượt chạy, giữ tài khoản demo để test lại. Muốn trạng thái hoàn toàn sạch, tạo database test mới rồi chạy schema/seed; seed lại không phải reset database.

## 9. Kiểm thử tự động các nhóm hàm

`package.json` có `npm test` tương ứng `node --test`. File `tests/auth.cookies.test.js` hiện có 17 ca HTTP kiểm tra cookie/session và xác thực: login không lộ refresh token, thuộc tính/TTL cookie, access token 5 phút có role, refresh lấy role mới nhất, từ chối body-token, cookie/token thiếu/sai/hết hạn, logout chặn refresh nhưng access token còn dùng đến hết hạn, Secure trên production và login thất bại. Test còn xác nhận request thông thường không đọc session/user từ repository, me chỉ đọc user một lần, API quản trị kiểm tra session/quyền mới nhất, và user bị xóa không thể refresh hoặc dùng API quản trị. Các test dùng JWT/service thật, repository giả lập; không kết nối PostgreSQL/R2. Chúng chưa thay thế bộ test đầy đủ hoặc ma trận ca lỗi ở trên.

Khi bổ sung test tự động, đặt file dạng `tests/*.test.js` hoặc `tests/**/*.test.js`, dùng `node:test` và `node:assert/strict`, sau đó:

```powershell
npm test
node --test tests/auth.cookies.test.js
```

Lệnh thứ hai chạy riêng bộ test cookie đã có. Chạy unit trước, integration trên database test sau, rồi chạy workflow HTTP hoàn chỉnh. Không có sẵn script test coverage riêng trong package.json.

### 9.1. Unit test: truyền mock vào constructor

Các class service/controller/repository cho phép thay phụ thuộc. Dùng named export như `AuthService`, `AssignmentsService`, `UsersService`, `UserImagesService`; tránh gọi singleton phụ thuộc database thật trong unit test.

| Nhóm hàm | Các nhánh cần kiểm tra |
|---|---|
| `AuthService.register/login/getMe/refresh/authenticateAccessToken/authenticateSession/logout` | Đăng ký; sai credential; tạo session; token đúng/sai loại/hết hạn/role; access auth không gọi DB; refresh/API quản trị kiểm tra session/user; logout chỉ revoke đúng session và token thông thường còn hiệu lực đến hết hạn |
| `UsersService.getAllUsers/getUserById/createUser/updateUser/deleteUser` | Chuyển tiếp dữ liệu đọc; hash password; mặc định role; whitelist thay đổi; email trùng; user mất; mapping unique/FK |
| `ClassesService.getAllClasses/getClassById/createClass/updateClass/deleteClass` | Đúng user/quyền; lớp mất; mentor mất; ngày tạo và ngày PATCH ghép với giá trị cũ; mapping constraint |
| `ClassMembersService.getClassMembers/addClassMember/removeClassMember` | Admin/mentor/enrolled/outsider; user không MEMBER; trùng enrollment; class/user mất; không xóa progress/submission khi remove |
| `ClassAccessService.requireUser/requireClassMentor/requireLessonReader/requireEnrolledMember` | Không user; không class; đúng/sai mentor; enrollment và role; Admin không tự vượt quyền nội dung |
| `LessonsService.getClassLessons/getLessonById/createLesson/updateLesson/deleteLesson` | Quyền lớp; tự gắn creator; field sửa; order trùng; resource mất; mapping FK |
| `LessonProgressService.completeLesson/getClassProgress` | Đúng enrollment; lesson mất; mapping FK; tiến độ 0/33.33/100; trả đúng số đếm |
| `AssignmentsService.getClassAssignments/getAssignment/createAssignment/updateAssignment/deleteAssignment` | Quyền đọc/mentor; resource mất; field ghi; mapping FK |
| `AssignmentsService.getAssignmentSubmissions/getMySubmission/createSubmission/updateMySubmission/reviewSubmission` | Chủ bài; enrollment; deadline; nội dung sau merge; trùng bài; bài đã chấm; điểm trong/ngoài maximum; người chấm |
| `UserImagesService.uploadAndSave/deleteFile` | User/ảnh mất; lưu metadata; cleanup khi DB lỗi; xóa R2 lỗi không xóa DB; đúng cặp ảnh/user |
| `UploadService.formatUploadedFile/formatUploadedFiles/deleteUploadedFile` | Không file; UUID/key; PUT metadata; upload một phần lỗi; cleanup; URL → key; DELETE lỗi trả false; input rỗng trả false |
| `hashPassword/verifyPassword` | Cùng password có salt/hash khác; xác minh đúng/sai; hash hỏng/sai thuật toán/sai cấu trúc trả false |
| `checkTokenConfig/signToken/verifyTokenPayload/verifyToken` | Secret ngắn/trùng; TTL sai; loại token sai; chữ ký/header/claims sai; hết hạn; iat tương lai; ID/session sai; trả đúng user ID |
| `validate`, các bộ `*Rules` | Chạy với request qua HTTP nhỏ để có đúng req.body/params; kiểm tra sanitizer, field lạ, null/thiếu và giới hạn biên |
| `requireAuth/requireActiveSession/requireRole` | Header đúng/sai; gắn đúng req.user/sessionId; auth thông thường không DB; API quản trị đọc session và user mới nhất trước kiểm tra role; lỗi service vào next; thiếu user/sai role |
| `requireRefreshToken`, `readRefreshCookie/setRefreshCookie/clearRefreshCookie` | Cookie thiếu/rỗng/sai; chỉ nhận cookie; HttpOnly/Strict/Path/Secure/TTL; xóa cùng scope; không lộ refresh token trong JSON |
| Multer middleware | Sai field, số lượng, MIME, kích thước; chuẩn hóa lỗi thành 400 |
| Các hàm controller | Đúng params/body/user truyền sang service; status/message/data đúng; user không tồn tại thành 404; rejection đi vào next |
| `catchAsync`, `sendSuccess`, `sendError`, `errorHandler`, các lớp ApiError | Chuyển rejection; có/không data/errors; JSON parse 400; ApiError đúng status; lỗi lạ 500 không lộ chi tiết |
| `BaseFactory.build/buildMany/create/createMany` và factory con | Override/default; ID liên quan bắt buộc; count âm/không nguyên; count=0; tạo đúng entity và dữ liệu |
| `seedDemo` | Tạo đủ dữ liệu; chạy lần hai không thêm trùng; không đổi user cũ; password quá ngắn bị từ chối; rollback transaction khi lỗi |

Ví dụ unit test không cần kết nối database (đoạn dưới là mẫu để tạo file khi triển khai test):

```javascript
import test from "node:test";
import assert from "node:assert/strict";
import { LessonProgressService } from "../src/service/lessonProgress.service.js";

test("progress làm tròn 1/3 thành 33.33 và dùng đúng user", async () => {
  const calls = [];
  const service = new LessonProgressService({
    lessonsRepository: {},
    classAccessService: {
      async requireEnrolledMember(classId, user) {
        calls.push([classId, user.id]);
      },
    },
    progressRepository: {
      async getClassProgress(classId, memberId) {
        assert.equal(classId, 7);
        assert.equal(memberId, 9);
        return { total: 3, completed: 1 };
      },
    },
  });
  const result = await service.getClassProgress(7, { id: 9, role: "MEMBER" });
  assert.deepEqual(result, {
    totalLessons: 3, completedLessons: 1, progress: 33.33,
  });
  assert.deepEqual(calls, [[7, 9]]);
});
```

Với deadline, mock thời gian ở ba điểm trước/bằng/sau deadline. Code hiện chặn khi `deadline < now`, nên tại đúng bằng chưa bị chặn. Với bài đã chấm và deadline cũng đã qua, `updateMySubmission` kiểm tra đã chấm trước deadline; assertion cần theo đúng nhánh được thực thi.

### 9.2. Integration test: repository và HTTP thật

Mock không chứng minh được ràng buộc PostgreSQL. Integration test dùng schema thật và database test riêng:

| Repository / thành phần | Cần xác minh |
|---|---|
| `BaseRepository` | INSERT/UPDATE/DELETE RETURNING; lọc allowedFields; không trả cột select:false; undefined bỏ qua, null được ghi; trả null khi không có bản ghi |
| `UsersRepository` | Mặc định không lấy password_hash; chỉ findByEmail đọc hash; email không phân biệt hoa thường, escape ký tự LIKE, excludedId |
| `AuthSessionsRepository` | findActive chỉ session đúng user, chưa revoke, chưa hết hạn; revoke lặp lại không mở lại session |
| `ClassesRepository` | List chỉ lớp được phép; Admin thấy tất cả; không trùng lớp khi vừa mentor vừa có membership; isMember đúng |
| `ClassMembersRepository` | Unique cặp class/member, danh sách kèm user công khai, xóa đúng cặp |
| `LessonsRepository` | Order list, unique theo lớp, creator/FK, cascade progress |
| `LessonProgressRepository` | Upsert idempotent, giữ completed_at, aggregate đúng lớp và member |
| `AssignmentsRepository` | Thứ tự list, numeric/date/null, whitelist update, cascade submission |
| `SubmissionsRepository` | Một bài/member/assignment; GET me tách user; update không đổi owner/điểm; review gắn reviewer và thời gian |
| `UserImagesRepository` | Tạo nhiều dòng, tra/xóa theo cả userId và imageId |
| HTTP qua `src/app.js` | Thứ tự middleware; response JSON; toàn bộ ma trận 38 endpoint; 400/401/403/404/409/500/502 |

Có thể khởi tạo `app.listen(0)` trong test HTTP để dùng port ngẫu nhiên, rồi đóng HTTP server và `AppDataSource` ở bước teardown. Đặt biến môi trường test **trước khi import** module config/app, vì config đọc env ngay khi được import. Nếu dùng transaction để rollback fixture, phải bảo đảm repository/request cùng dùng transaction manager đó; server dùng connection khác sẽ không tự nhìn thấy dữ liệu fixture chưa commit.

## 10. Ghi kết quả và điều kiện hoàn tất

Lưu mỗi kết quả theo mẫu sau trong báo cáo test của nhóm:

| Case ID | Endpoint / hàm | User / fixture | Input | Expected | Actual | PASS/FAIL/BLOCKED | Bằng chứng |
|---|---|---|---|---|---|---|---|
| S05 | POST submission | member1, assignment QA chưa quá hạn đã có bài | content hợp lệ | 409, vẫn một bài | Điền sau khi chạy | Chưa chạy | Response + truy vấn số dòng |

Không ghi access token, refresh token, password hash hoặc secret thật vào báo cáo. Với ca không chạy được vì thiếu R2, ghi BLOCKED kèm điều kiện thiếu; không tính PASS.

Hoàn tất khi:

- Đã chạy workflow chạm đủ 38 endpoint với đúng user và xác minh dữ liệu sau mutation.
- Đã chạy ca validation/phân quyền/nghiệp vụ của từng nhóm, gồm cả owner khác và lớp khác.
- Đã kiểm tra logout, idempotent completion, unique dưới request đồng thời, cascade và RESTRICT.
- Đã kiểm thử ảnh/R2 hoặc ghi rõ ca BLOCKED; đã ghi nhận các giới hạn hiện có như upload public và race trong service.
- Nếu có bổ sung test Node, runner phát hiện số test thực tế lớn hơn 0, không có test thất bại; các lỗi còn lại được ghi rõ.
- Dữ liệu QA và object R2 của lượt test đã được dọn; kết quả có đủ bằng chứng để người khác chạy lại.
