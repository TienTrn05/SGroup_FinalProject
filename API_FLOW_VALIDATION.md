# Luồng API, validation và kiểm soát dữ liệu

Tài liệu mô tả mã nguồn tại ngày 29/11/2026. Phạm vi gồm 38 endpoint trong `src/route/`, từ lúc nhận request đến khi lưu dữ liệu và trả response. Hướng dẫn kiểm thử nằm trong [TESTING_GUIDE.md](TESTING_GUIDE.md).

## 1. Cấu trúc xử lý một request

Base URL khi chạy local: `http://localhost:3000`. Các route được mount từ `/`, không có tiền tố `/api`.

```mermaid
flowchart TD
    A[Client gửi HTTP request] --> B[app.js: express.json]
    B --> C[route/route.js: chọn router]
    C --> D{API cần xác thực?}
    D -- Có --> E[requireAuth: verify JWT, lấy ID và role, không DB]
    E --> F{Route yêu cầu ADMIN?}
    F -- Có --> G[requireActiveSession: session và user trong DB, rồi requireRole]
    F -- Không --> H[validate: params và body]
    G --> H
    D -- Không --> H
    H --> I[Controller: đọc params, body, req.user]
    I --> J[Service: quyền trên tài nguyên và nghiệp vụ]
    J --> K[Repository: TypeORM và danh sách field được ghi]
    K --> L[(PostgreSQL: NOT NULL, UNIQUE, FK, CHECK)]
    L --> M[Controller: sendSuccess]
    B -. Lỗi .-> N[errorHandler]
    E -. Lỗi .-> N
    G -. Lỗi .-> N
    H -. Lỗi .-> N
    J -. Lỗi .-> N
    K -. Lỗi .-> N
    N --> O[JSON lỗi và HTTP status]
```

Upload có thêm bước Multer sau validation ID và trước controller; không đi qua `requireAuth`. Refresh/logout đi qua validation body rỗng và `requireRefreshToken` đọc cookie trước controller, không cần Bearer token. Các API GET danh sách không có dữ liệu đầu vào cần validate có thể đi thẳng đến controller.

| Tầng | File chính | Trách nhiệm |
|---|---|---|
| Khởi động | `src/index.js`, `src/config/env.config.js` | Đọc `.env`, kiểm tra JWT config, kết nối database rồi mở port |
| HTTP | `src/app.js`, `src/route/*.js` | Parse JSON, xác định endpoint, xếp thứ tự middleware |
| Authentication | `src/middleware/auth.js`, `src/service/auth.service.js` | `requireAuth` verify JWT không DB; `requireActiveSession` kiểm tra session/user cho route quản trị; gắn `req.userId`, `req.user`, `req.sessionId` |
| Refresh cookie | `src/middleware/refreshToken.js`, `src/utils/refreshCookie.js` | Đọc cookie vào `req.refreshToken`, đặt/xóa HttpOnly cookie |
| Validation | `src/middleware/*validate.js` | Kiểm tra cấu trúc, field, kiểu, khoảng giá trị; chuẩn hóa dữ liệu |
| Controller | `src/controller/*.js` | Gọi service, chọn mã HTTP và message; dùng `catchAsync` chuyển lỗi đến error handler |
| Service | `src/service/*.js` | Kiểm tra ownership, membership, deadline, trạng thái chấm bài, dữ liệu liên quan |
| Repository | `src/repository/*.js` | Truy vấn TypeORM, chỉ cập nhật field cho phép, trả bản ghi sau mutation |
| Database | `src/migrations/*.sql`, `src/entities/*.js` | Ràng buộc dữ liệu; `synchronize: false`, không tự tạo schema |

## 2. Quy ước quyền truy cập

Database chỉ có hai role: `ADMIN`, `MEMBER`. **Mentor là người có `users.id = classes.mentor_id`**, không có role `MENTOR`. Một user có thể là mentor của lớp A và là học viên của lớp B.

| Ký hiệu | Ý nghĩa |
|---|---|
| Public | Không yêu cầu Bearer access token |
| Đăng nhập | Access token hợp lệ; `requireAuth` lấy ID/role từ JWT và không truy vấn DB |
| Admin | `req.user.role === "ADMIN"`; các API quản trị chạy thêm `requireActiveSession` để kiểm tra session và quyền hiện tại trong DB |
| Mentor lớp | Đăng nhập và ID user trùng `mentor_id` của chính lớp đang thao tác |
| Học viên lớp | Đăng nhập, role `MEMBER`, có cặp `(class_id, member_id)` trong `class_members` |
| Người đọc nội dung | Mentor lớp hoặc học viên lớp |

Admin được quản lý user, lớp và enrollment. API lesson/assignment/submission **không có cơ chế bỏ qua kiểm tra quyền cho Admin**. Admin chỉ có quyền mentor nếu được gán `mentor_id`; quyền học viên vẫn yêu cầu role `MEMBER` và enrollment.

`GET /classes` và `GET /classes/:classId` có ngoại lệ riêng cho Admin xem toàn bộ lớp. `GET /classes/:classId/members` cho Admin hoặc mentor xem danh sách; học viên thông thường không được xem.

## 3. Danh mục đầy đủ API

Mã HTTP trong bảng là khi thành công. Các thao tác DELETE hiện trả `200` kèm bản ghi đã xóa.

| # | Method và endpoint | Quyền | Xử lý / kết quả | HTTP |
|---|---|---|---|---|
| 01 | `POST /auth/register` | Public | Tạo user MEMBER; không tự đăng nhập | 201 |
| 02 | `POST /auth/login` | Public | Tạo session, trả user/accessToken trong JSON, refresh token trong HttpOnly cookie | 200 |
| 03 | `POST /auth/refresh` | Refresh cookie hợp lệ | Trả access token mới của session hiện tại | 200 |
| 04 | `POST /auth/logout` | Refresh cookie hợp lệ | Thu hồi session và xóa cookie | 200 |
| 05 | `GET /auth/me` | Đăng nhập | Trả user đang đăng nhập | 200 |
| 06 | `GET /users` | Admin | Danh sách user theo ID tăng dần | 200 |
| 07 | `POST /users` | Admin | Tạo user, có thể chọn ADMIN hoặc MEMBER | 201 |
| 08 | `GET /users/:id` | Admin | Chi tiết user | 200 |
| 09 | `PATCH /users/:id` | Admin | Cập nhật field user được phép | 200 |
| 10 | `DELETE /users/:id` | Admin | Xóa user nếu ràng buộc dữ liệu cho phép | 200 |
| 11 | `GET /classes` | Đăng nhập | Admin xem tất cả; user khác xem lớp làm mentor hoặc đã tham gia | 200 |
| 12 | `POST /classes` | Admin | Tạo lớp, mentor có thể null | 201 |
| 13 | `GET /classes/:classId` | Admin / mentor / user có enrollment | Chi tiết lớp | 200 |
| 14 | `PATCH /classes/:classId` | Admin | Cập nhật lớp, kiểm tra lại cặp ngày sau khi ghép dữ liệu cũ | 200 |
| 15 | `DELETE /classes/:classId` | Admin | Xóa lớp và dữ liệu con theo FK | 200 |
| 16 | `GET /classes/:classId/members` | Admin / mentor lớp | Danh sách enrollment và thông tin user công khai | 200 |
| 17 | `POST /classes/:classId/members` | Admin | Thêm user MEMBER vào lớp | 201 |
| 18 | `DELETE /classes/:classId/members/:memberId` | Admin | Xóa enrollment; giữ progress và submission | 200 |
| 19 | `GET /classes/:classId/lessons` | Người đọc nội dung | Danh sách lesson theo `order_index`, rồi ID tăng dần | 200 |
| 20 | `POST /classes/:classId/lessons` | Mentor lớp | Tạo lesson, tự gắn người tạo | 201 |
| 21 | `GET /lessons/:lessonId` | Người đọc nội dung | Chi tiết lesson của lớp có quyền | 200 |
| 22 | `PATCH /lessons/:lessonId` | Mentor lớp | Sửa title/content/order | 200 |
| 23 | `DELETE /lessons/:lessonId` | Mentor lớp | Xóa lesson và progress của lesson | 200 |
| 24 | `POST /lessons/:lessonId/complete` | Học viên lớp | Ghi nhận hoàn thành; gọi lại không tạo bản ghi trùng | 200 |
| 25 | `GET /classes/:classId/progress` | Học viên lớp | Tổng lesson, số đã hoàn thành, phần trăm của chính user | 200 |
| 26 | `GET /classes/:classId/assignments` | Người đọc nội dung | Assignment theo thời gian tạo và ID giảm dần | 200 |
| 27 | `POST /classes/:classId/assignments` | Mentor lớp | Tạo assignment | 201 |
| 28 | `GET /assignments/:assignmentId` | Người đọc nội dung | Chi tiết assignment | 200 |
| 29 | `PATCH /assignments/:assignmentId` | Mentor lớp | Sửa assignment | 200 |
| 30 | `DELETE /assignments/:assignmentId` | Mentor lớp | Xóa assignment và submission theo FK | 200 |
| 31 | `POST /assignments/:assignmentId/submissions` | Học viên lớp | Nộp bài một lần, trước deadline | 201 |
| 32 | `GET /assignments/:assignmentId/submissions/me` | Học viên lớp | Xem bài của chính mình, chưa nộp trả 404 | 200 |
| 33 | `PATCH /submissions/:submissionId` | Chủ bài và học viên lớp | Sửa trước deadline và trước khi được chấm | 200 |
| 34 | `GET /assignments/:assignmentId/submissions` | Mentor lớp | Danh sách bài nộp theo thời gian nộp và ID giảm dần | 200 |
| 35 | `PATCH /submissions/:submissionId/review` | Mentor lớp | Chấm điểm, ghi nhận người chấm và thời gian | 200 |
| 36 | `POST /upload/users/:id/image` | Public hiện tại | Upload một ảnh, lưu URL vào database | 201 |
| 37 | `POST /upload/users/:id/images` | Public hiện tại | Upload 1–5 ảnh, lưu các URL | 201 |
| 38 | `DELETE /upload/users/:id/images/:imageId` | Public hiện tại | Kiểm tra ảnh thuộc user ID trên URL, xóa R2 rồi xóa dòng database | 200 |

## 4. Validation đầu vào hoạt động thế nào?

### 4.1. Hàm `validate(rules)`

Nguồn: `src/middleware/validate.js`.

1. Chạy lần lượt `rule.run(req)` cho từng rule.
2. Rule có thể kiểm tra và đồng thời sửa `req.body` hoặc `req.params` bằng `.trim()`, `.toInt()`, `.toFloat()` và sanitizer email.
3. `.bail()` dừng các bước còn lại của chain khi bước trước sai; không dừng tất cả các chain khác.
4. Tổng hợp `validationResult(req)`. Hợp lệ thì `next()`; không hợp lệ tạo `BadRequestError("Validation failed")`.
5. Chỉ đưa `{ field, message }` vào `errors`, không trả giá trị bị từ chối vì có thể chứa mật khẩu.

Các body tạo/sửa có whitelist sẽ từ chối field lạ bằng `400`, thay vì âm thầm bỏ qua. PATCH user/class/lesson/assignment/submission đều yêu cầu ít nhất một field được phép. GET và DELETE không có whitelist body chung.

`optional()` bỏ qua field không được gửi; `optional({ values: "null" })` bỏ qua cả thiếu field và `null`. Do đó `null` chỉ được dùng cho field cho phép xóa giá trị, không thay thế được field bắt buộc như name/title/password/score.

### 4.2. Bảng quy tắc cụ thể

| Nhóm / field | Quy tắc và chuẩn hóa |
|---|---|
| ID trên URL | `id`, `classId`, `memberId`, `lessonId`, `assignmentId`, `submissionId`, `imageId`: số nguyên từ 1 đến 2147483647, sau đó `.toInt()` |
| Register | Chỉ `name`, `email`, `password`; cả ba bắt buộc; gửi `role` bị 400 |
| User name | String, trim, 2–100 ký tự |
| Email | String, trim, tối đa 255 ký tự, email hợp lệ, chuyển chữ thường |
| Password | String dài 8–128 ký tự; không trim, chưa bắt buộc chữ hoa/số/ký tự đặc biệt |
| User role | Nếu gửi phải là `ADMIN` hoặc `MEMBER`, không nhận `MENTOR` |
| Login | Chỉ `email`, `password`, dùng cùng quy tắc email/password |
| Refresh/logout | Không body hoặc `{}`; không nhận token/field khác trong body. Bắt buộc cookie `refreshToken`; thiếu cookie trả 401; tính hợp lệ JWT/session do service kiểm tra |
| Class name | String, trim, 1–255 ký tự; bắt buộc khi tạo |
| Class description | Không bắt buộc, string hoặc null |
| Class dates | Không bắt buộc, null hoặc string `YYYY-MM-DD`; phải là ngày thực, năm khác `0000` |
| Class mentor_id | Không bắt buộc, null hoặc số nguyên dương trong khoảng PostgreSQL integer; `.toInt()` |
| Add member | Chỉ `memberId`; bắt buộc number hoặc string số nguyên hợp lệ; `.toInt()` |
| Lesson title | String, trim, 1–255 ký tự; bắt buộc khi tạo |
| Lesson content | Không bắt buộc, string hoặc null |
| Lesson order_index | Bắt buộc khi tạo; number hoặc string số nguyên 1–2147483647; `.toInt()` |
| Complete lesson | Không có body hoặc JSON object rỗng `{}`; field bổ sung bị 400 |
| Assignment title | String, trim, 1–255 ký tự; bắt buộc khi tạo |
| Assignment description | Không bắt buộc, string hoặc null |
| Assignment deadline | Không bắt buộc, null hoặc giá trị qua `isISO8601({ strict: true, strictSeparator: true })`; nên gửi datetime có `T` và timezone như `2026-12-15T12:00:00.000Z` |
| Assignment maximum_score | Bắt buộc khi tạo; number hoặc string số, không rỗng; lớn hơn 0 và tối đa 999.99; `.toFloat()` |
| Submission body | Chỉ `content`, `repository_url`; phải có ít nhất một key |
| Submission content | Không bắt buộc, string hoặc null; service yêu cầu nội dung sau trim hoặc URL không rỗng |
| Submission repository_url | Không bắt buộc, string hoặc null; nếu string phải là URL HTTP/HTTPS có protocol, tối đa 500 ký tự |
| Review score | Bắt buộc; number hoặc string số trong khoảng 0–999.99; `.toFloat()`; service kiểm tra thêm với maximum_score |
| Review feedback | Không bắt buộc, string hoặc null; body chỉ nhận score/feedback |
| Upload | `multipart/form-data`; field `image` cho một file, `images` cho 1–5 file; mỗi file tối đa 5 × 1024 × 1024 byte; MIME JPEG, PNG, WebP hoặc GIF |

Giới hạn số chữ số thập phân của điểm chưa được middleware kiểm tra riêng; PostgreSQL dùng `numeric(5,2)`. Giá trị số dạng string có thể hợp lệ và được chuyển thành number trước khi gọi service. Cột numeric có thể được đọc về dưới dạng string; phía client nên dùng `Number(...)` khi so sánh điểm.

### 4.3. Ví dụ luồng request hợp lệ và không hợp lệ

```http
POST /classes/12/lessons
Authorization: Bearer <access-token-cua-mentor-lop-12>
Content-Type: application/json

{"title":"  Routing  ","content":"Nội dung bài học","order_index":"2"}
```

`requireAuth` tìm user hiện tại → validation chuyển title thành `Routing`, order_index thành số `2` → controller chuyển classId/body/user sang service → service kiểm tra `classes.mentor_id` → repository INSERT với `created_by = req.user.id` → database kiểm tra unique `(class_id, order_index)` → trả 201.

Nếu thêm `created_by` vào body thì 400 do field lạ. Nếu token hợp lệ nhưng user không phải mentor thì 403, với điều kiện body đã qua validation. Nếu order đã được dùng trong lớp thì 409. Nếu không có token thì 401 trước bước validate.

## 5. Workflow theo nghiệp vụ

### 5.1. Đăng ký, đăng nhập, refresh và logout

```mermaid
sequenceDiagram
    participant C as Client
    participant A as AuthService
    participant U as UsersRepository
    participant S as AuthSessionsRepository
    C->>A: register(name, email, password)
    A->>U: Kiểm tra email, lưu password_hash và role MEMBER
    A-->>C: 201, user công khai
    C->>A: login(email, password)
    A->>U: Tìm user kèm password_hash để xác minh
    A->>S: Tạo session UUID với expires_at của refresh token
    A-->>C: 200, JSON user/accessToken, Set-Cookie refreshToken
    C->>A: API bảo vệ với Bearer accessToken
    A->>A: Verify access JWT, lấy ID và role, không truy vấn DB
    opt API quản trị nhạy cảm
        A->>S: requireActiveSession: kiểm tra session còn hiệu lực
        A->>U: Đọc user và kiểm tra role hiện tại
    end
    A-->>C: Cho phép request tiếp tục
    C->>A: POST refresh, cookie refreshToken, body rỗng
    A->>S: Kiểm tra session còn hiệu lực
    A->>U: Đọc user và role mới nhất
    A-->>C: Access token mới có role hiện tại, cùng session
    C->>A: POST logout, cookie refreshToken, body rỗng
    A->>S: Ghi revoked_at
    A-->>C: 200, Logout successful, xóa cookie
```

Mật khẩu được hash bằng scrypt với salt ngẫu nhiên, không lưu plaintext. `User.password_hash` có `select: false`; login chủ động đọc hash để xác minh rồi loại khỏi response.

JWT ký HS256, chứa `sub`, `sid`, `type`, `iat`, `exp`, `jti`; access token có thêm `role` (`ADMIN` hoặc `MEMBER`), refresh token không chứa role. Hàm verify kiểm tra chữ ký, header, loại token, định dạng ID/session, role hợp lệ cho access token, thời điểm phát hành và thời hạn. Hai secret phải khác nhau, mỗi secret ít nhất 32 byte; TTL là số nguyên dương tính bằng giây. Cấu hình khuyến nghị: access 300 giây (5 phút), refresh/session 604800 giây (7 ngày).

Login đặt cookie `refreshToken` với `HttpOnly`, `SameSite=Strict`, `Path=/auth`, không có Domain nên chỉ thuộc host API. `Max-Age` theo `JWT_REFRESH_EXPIRES_IN`; `NODE_ENV=production` bật `Secure` và yêu cầu HTTPS. Controller loại refreshToken khỏi JSON response. Frontend không đọc/lưu refresh token bằng JavaScript.

Refresh chỉ trả access token mới, không xoay refresh token hoặc gia hạn cookie. Refresh/logout chỉ đọc cookie, không nhận refresh token qua JSON body. Frontend dùng `credentials: "include"` cho login/refresh/logout; nếu frontend khác origin cần cấu hình CORS credentials với origin cụ thể (app hiện chưa cấu hình CORS). SameSite=Strict phục vụ frontend/API cùng site; khác site cần thiết kế CORS/cookie và bảo vệ CSRF tương ứng.

Logout không cần access token còn hạn; refresh token trong cookie vẫn phải hợp lệ. Sau khi revoke session thành công, server clear cookie với cùng Path/HttpOnly/SameSite/Secure. Gửi lại cookie gốc chưa hết hạn vẫn logout được 200, nhưng browser đã xóa cookie thì gọi logout tiếp nhận 401. Thu hồi một session chặn refresh và các API dùng `requireActiveSession` ngay; access token đã cấp vẫn qua xác thực thông thường đến hết hạn. Client phải xóa access token khi logout. Session đăng nhập khác vẫn hoạt động. Mỗi cookie jar chỉ giữ một refresh cookie cho cùng host/path, login tài khoản khác sẽ thay cookie hiện tại.

`requireAuth` chỉ tạo `req.user = { id, role }` từ JWT và không truy vấn session/user. `GET /auth/me` đọc profile hiện tại một lần. Các API `/users` và thao tác tạo/sửa/xóa lớp, thêm/xóa enrollment dùng thêm `requireActiveSession` trước `requireRole`, nên kiểm tra session và lấy role mới nhất từ DB mỗi lần. Hạ quyền, xóa user hoặc revoke session có hiệu lực ngay trên các API quản trị này. Các API thông thường dùng role trong access token đến hết hạn; quyền mentor/enrollment vẫn được kiểm tra theo dữ liệu nghiệp vụ hiện tại. Xóa user chặn `/auth/me`, refresh và API quản trị ngay, nhưng JWT cũ vẫn qua xác thực thông thường đến hết hạn. Đổi mật khẩu hiện chưa tự thu hồi các session đã đăng nhập.

Access token cũ thiếu role hoặc có TTL khác cấu hình mới sẽ bị từ chối 401 sau nâng cấp. Refresh cookie còn hiệu lực vẫn có thể dùng để lấy access token mới.

### 5.2. Quản lý user

Admin → validate dữ liệu → `UsersService` kiểm tra email trùng → hash mật khẩu khi tạo/đổi → repository ghi field cho phép → trả user công khai.

Email được kiểm tra không phân biệt hoa thường; cập nhật email bỏ qua chính ID đang sửa khi kiểm tra trùng. Repository escape `%`, `_`, `\` khi dùng `ILIKE` để tra email theo giá trị chính xác. Duplicate email trả 409; user không tồn tại khi GET/PATCH/DELETE trả 404. Xóa user có dữ liệu FK RESTRICT trả 409.

### 5.3. Tạo lớp và quản lý học viên

1. Admin tạo lớp bằng `POST /classes`, có thể gán mentor là một user đang tồn tại. Service không bắt mentor có role cụ thể.
2. Service kiểm tra `start_date <= end_date` nếu có cả hai; PATCH ghép ngày mới với ngày hiện có trước khi so sánh.
3. Admin thêm học viên qua `POST /classes/:classId/members` với `{ "memberId": 5 }`.
4. Service kiểm tra lớp tồn tại → user tồn tại → role phải MEMBER → INSERT enrollment. Unique constraint chống thêm trùng, kể cả hai request đồng thời; lỗi trùng trả 409.
5. User xem danh sách lớp của mình; mentor/Admin xem danh sách học viên theo quyền.
6. Khi xóa enrollment, progress và submission cũ vẫn còn. Học viên mất quyền truy cập lớp/nội dung nếu không đồng thời là mentor; thêm lại enrollment cho phép truy cập dữ liệu cũ.

### 5.4. Lesson và tiến độ học tập

Mentor tạo lesson trong lớp → hệ thống tự gắn `class_id`, `created_by` → unique `(class_id, order_index)` đảm bảo thứ tự không trùng trong cùng lớp. Cùng order ở hai lớp khác nhau được phép.

Học viên đã tham gia lớp đọc lesson → `POST /lessons/:lessonId/complete` → lấy member ID từ token → upsert theo `(lesson_id, member_id)`. Gọi nhiều lần vẫn có một dòng progress và giữ thời gian hoàn thành ban đầu.

`GET /classes/:classId/progress` chỉ trả tiến độ của user hiện tại:

```json
{
  "success": true,
  "message": "Progress retrieved successfully",
  "data": { "totalLessons": 3, "completedLessons": 1, "progress": 33.33 }
}
```

Công thức: `Math.round((completed / total) * 10000) / 100`; lớp chưa có lesson trả 0. Hai số đếm được lấy trong cùng một truy vấn aggregate. Xóa lesson cascade progress liên quan nên tổng và số hoàn thành thay đổi tương ứng.

### 5.5. Assignment → nộp bài → sửa bài → chấm điểm

```mermaid
flowchart TD
    A[Mentor tạo assignment] --> B[Member có enrollment xem bài]
    B --> C{Đã quá deadline?}
    C -- Có --> X[409: không thể nộp hoặc sửa]
    C -- Chưa hoặc deadline null --> D{Content hoặc URL có nội dung?}
    D -- Không --> Y[400]
    D -- Có --> E[POST submission: lấy member_id từ token]
    E --> F{Đã có bài của member cho assignment?}
    F -- Có --> Z[409: trùng bài nộp]
    F -- Chưa --> G[201: tạo submission]
    G --> H{Member muốn sửa?}
    H -- Có --> I[Kiểm tra chủ bài, enrollment, chưa chấm, deadline]
    I --> J[Ghép dữ liệu cũ và mới, kiểm tra nội dung, ghi submitted_at mới]
    G --> K[Mentor xem danh sách bài nộp]
    J --> K
    K --> L[Review: 0 đến maximum_score]
    L --> M[Ghi score, feedback, reviewed_by, reviewed_at]
    M --> N[Member xem bài và kết quả của mình]
```

Các điểm kiểm soát chính:

- `member_id` và `reviewed_by` lấy từ user đã xác thực; client không được tự gửi các field đó.
- Chỉ một submission cho mỗi cặp assignment/member. Trùng trả 409 qua `uq_submission`.
- Deadline null nghĩa là không giới hạn. Service từ chối khi `deadline < Date.now()`; không yêu cầu deadline của assignment mới phải nằm trong tương lai.
- PATCH bài nộp kiểm tra chủ bài trước, rồi enrollment, trạng thái đã chấm, deadline và nội dung sau khi ghép. Không cho xóa hết cả content lẫn URL.
- Bài đã có `reviewed_at` không được học viên sửa, kể cả điểm bằng 0; mentor có thể chấm lại.
- Review không yêu cầu còn deadline. Score phải 0–999.99 ở middleware và không vượt maximum_score ở service.
- Sửa maximum_score hiện chưa đối chiếu lại điểm của các bài đã được chấm. Kiểm tra và ghi dữ liệu là nhiều bước, chưa có khóa/transaction bao trọn để bảo vệ mọi tình huống đồng thời.

### 5.6. Upload và xóa ảnh

Upload: validate user ID → Multer nhận file vào RAM → kiểm tra user tồn tại → sinh tên UUID, PUT object `uploads/<uuid><extension>` lên R2 → INSERT `user_images` → trả ID/URL/metadata file.

Upload nhiều file dùng `Promise.allSettled`. Nếu một upload lỗi, hệ thống cố xóa các object đã upload thành công rồi ném lỗi; nếu lưu database lỗi sau khi upload thành công, cũng cố xóa các object đó. Đây là cơ chế bù trừ, không phải transaction nguyên tử giữa R2 và PostgreSQL; cleanup có thể thất bại.

Xóa ảnh: tìm theo **cả `imageId` và `userId`** → không khớp trả 404 → DELETE R2 → nếu xóa R2 thất bại trả 502 và giữ dòng database → nếu thành công xóa dòng database, trả 200. Nếu database lỗi sau khi R2 đã xóa thì có thể còn dòng URL trỏ object không còn tồn tại.

Hiện ba route upload chưa có authentication/authorization. Kiểm tra ảnh thuộc user ID trên URL không xác minh danh tính người gọi. Multer kiểm tra MIME được khai báo, chưa kiểm tra chữ ký nội dung file. Đây là hành vi hiện tại cần được ghi nhận trong kết quả test.

## 6. Database bảo vệ dữ liệu như thế nào?

Schema mới phải chạy theo thứ tự `000_initial_schema.sql` → `001_assignments_submissions.sql`. `CREATE TABLE IF NOT EXISTS` không cập nhật cấu trúc một bảng cũ đã tồn tại; kết quả trên database cũ phụ thuộc constraint thực tế.

| Constraint / quan hệ | Tác dụng |
|---|---|
| `users_email_key` | Không cho email trùng theo unique constraint của database; service kiểm tra thêm không phân biệt hoa thường |
| `uq_class_member` | Một enrollment cho mỗi lớp/user |
| `uq_lesson_order` | Một order_index cho mỗi lớp |
| `uq_lesson_progress` | Một tiến độ cho mỗi lesson/member |
| `uq_submission` | Một bài nộp cho mỗi assignment/member |
| `chk_classes_date` | Chặn start_date lớn hơn end_date |
| `chk_assignment_maximum_score` | maximum_score phải lớn hơn 0 |
| `chk_submission_score` | Score null hoặc không âm; không kiểm tra score <= maximum_score |
| Xóa class | Cascade enrollment, lesson → progress, assignment → submission |
| Xóa lesson / assignment | Cascade progress / submission tương ứng |
| Xóa user | RESTRICT nếu còn enrollment/progress/bài nộp/lesson do user tạo; SET NULL mentor/reviewer; cascade ảnh trong DB và session |

Xóa user cascade dòng `user_images` trong PostgreSQL nhưng không gọi xóa object R2. Các quy tắc deadline, enrollment, owner bài nộp và score tối đa nằm ở service, không được toàn bộ constraint database thay thế.

`BaseRepository.updateRow` lọc theo danh sách field cho phép và bỏ qua field `undefined`; `null` vẫn được ghi nếu field cho phép. Mutation dùng `RETURNING` để lấy bản ghi của chính lệnh ghi; cột `select: false` bị loại khỏi dữ liệu trả về. TypeORM QueryBuilder dùng tham số cho các giá trị truy vấn, tránh nối trực tiếp input thành SQL.

## 7. Response và thứ tự lỗi

Thành công:

```json
{ "success": true, "message": "...", "data": { "id": 1 } }
```

Logout không có `data`. Danh sách rỗng vẫn trả 200 với `data: []`.

Validation thất bại:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [{ "field": "email", "message": "Email is not valid" }]
}
```

Lỗi ở cấp toàn body có thể có field là chuỗi rỗng. Không phải lỗi nào cũng có mảng `errors`.

| HTTP | Trường hợp |
|---|---|
| 400 | Validation; JSON sai cú pháp (`Invalid JSON body`); khoảng ngày sai; nội dung bài nộp rỗng; score vượt maximum_score; lỗi file đầu vào |
| 401 | Thiếu/sai/hết hạn token; thiếu refresh cookie; sai loại token; session hết hạn/đã logout; tài khoản không còn; sai email/mật khẩu |
| 403 | Có xác thực nhưng sai role, sai mentor, chưa enrollment hoặc sửa bài người khác |
| 404 | Route/resource không tồn tại; chưa có bài nộp; ảnh không thuộc user ID trong URL |
| 409 | Email/enrollment/order/bài nộp trùng; quá deadline; bài đã chấm; xóa dữ liệu bị FK chặn |
| 500 | Lỗi ngoài dự kiến, lỗi database/R2 chưa được ánh xạ; response chỉ `Internal Server Error` |
| 502 | Xóa object R2 thất bại theo `UserImagesService.deleteFile` |

Thứ tự cần nhớ khi debug:

1. JSON sai cú pháp bị chặn ở `express.json()` trước router, kể cả request không có token.
2. Với route cần xác thực, thiếu token thường trả 401 trước validation.
3. Với route Admin, user MEMBER thường nhận 403 trước validation ID/body.
4. Quyền trên lesson/assignment/submission được kiểm tra trong service, sau validation. Resource không tồn tại có thể trả 404 trước khi đến kiểm tra quyền trên lớp.
5. Lỗi PostgreSQL được service ánh xạ theo mã và tên constraint: `23505` cho unique, `23503`/`23001` cho quan hệ, `23514` cho check được xử lý ở class. Lỗi chưa được ánh xạ đi tới response 500.

## 8. Các giới hạn cần tính đến khi tích hợp

- Chưa có endpoint đổi role thành MENTOR; gán mentor bằng PATCH/POST class.
- Chưa có API xóa submission, bỏ hoàn thành lesson, hoặc xem tiến độ toàn bộ lớp cho mentor.
- GET danh sách hiện chưa triển khai pagination/search/filter theo query; không coi `?page=` là tính năng đã có.
- Chưa có middleware rate limit hoặc cấu hình CORS trong `app.js`.
- Deadline lưu bằng `timestamp` không có timezone; cần thống nhất timezone của tiến trình Node và database khi kiểm thử.
- Các kiểm tra ở service không bảo đảm tuyệt đối trước việc cập nhật/chấm bài/deadline diễn ra đồng thời; unique constraint chỉ bảo vệ các cặp đã khai báo.
- Tài liệu này phản ánh code hiện có; các giới hạn trên cần được phân biệt với yêu cầu cải tiến khi báo lỗi.
