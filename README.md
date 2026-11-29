# S-Group Learning Platform — Backend

REST API cho nền tảng quản lý lớp học và quá trình học tập nội bộ S-Group. Dự án hiện dùng Node.js, Express 5, JavaScript ES modules và PostgreSQL.

## Tính năng

- Đăng ký Member, đăng nhập, JWT access/refresh token và xem profile.
- Admin quản lý user, class và membership.
- Mentor được gán quản lý lesson trong lớp; Member đã tham gia lớp xem lesson và theo dõi tiến độ.
- Mentor tạo/quản lý assignment; member đã tham gia lớp nộp bài, cập nhật bài trước deadline và xem điểm/nhận xét.
- Upload và xóa ảnh qua Cloudflare R2.

Assignment/Submission có API và demo seed. Migration tạo hai bảng này nằm tại `src/migrations/001_assignments_submissions.sql`; các bảng nền như `users` và `classes` cần có sẵn.

## Công nghệ

- Node.js 20 trở lên, npm
- Express 5, `express-validator`, `pg`
- PostgreSQL
- Cloudflare R2 (chỉ cần cho chức năng ảnh)

## Cài đặt và chạy

### 1. Cài dependencies

```bash
npm install
```

### 2. Cấu hình môi trường

Sao chép `.env.example` thành `.env` ở thư mục gốc rồi cập nhật cấu hình:

```dotenv
PORT=3000
NODE_ENV=development

# DATABASE_URL được ưu tiên nếu có; nếu không thì dùng DB_*.
DATABASE_URL=
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=your-local-password
DB_NAME=sgroup

JWT_SECRET=replace-with-a-random-secret-at-least-32-bytes
JWT_REFRESH_SECRET=replace-with-a-different-random-secret-at-least-32-bytes
JWT_EXPIRES_IN=300
JWT_REFRESH_EXPIRES_IN=604800

# Chỉ cần khi sử dụng Cloudflare R2.
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_PUBLIC_URL=
```

Hai JWT secret phải khác nhau, mỗi secret dài ít nhất 32 byte. Thời hạn token tính bằng giây. Không commit `.env` hoặc chia sẻ secret thật.

### 3. Chuẩn bị database

Với database mới, tạo database theo `DB_NAME` trong `.env` (hoặc dùng database trong `DATABASE_URL` nếu đã cấu hình), mở Query Tool của database đó trong pgAdmin, rồi chạy lần lượt `src/migrations/000_initial_schema.sql`, `src/migrations/001_assignments_submissions.sql` và `src/migrations/002_class_mentors.sql`. Sau khi đã tạo đủ bảng, nạp dữ liệu demo bằng `npm run db:seed`. Đây là các file SQL chạy thủ công; project chưa có lệnh migration tự động.

Mentor được lưu trong bảng liên kết `class_mentors(class_id, mentor_id)`, mỗi lớp có thể có nhiều mentor. Code không đọc `classes.mentor_id`. Migration `002_class_mentors.sql` chuyển phân công từ cột cũ (nếu có) vào bảng liên kết, giữ các phân công hiện có rồi bỏ cột cũ. Chạy lại được trên schema mới. Với Neon, dùng kết nối trực tiếp (không có `-pooler` trong hostname) khi chạy migration.

## ERD

Sơ đồ gồm các bảng đang được code sử dụng. Assignment/Submission được tạo bằng migration riêng; các bảng nền cần được chuẩn bị trước.

```mermaid
erDiagram
    USERS ||--o{ CLASS_MENTORS : mentors
    CLASSES ||--o{ CLASS_MENTORS : assigns
    USERS ||--o{ CLASS_MEMBERS : joins
    CLASSES ||--o{ CLASS_MEMBERS : contains
    CLASSES ||--o{ LESSONS : contains
    USERS ||--o{ LESSONS : creates
    LESSONS ||--o{ LESSON_PROGRESS : has
    USERS ||--o{ LESSON_PROGRESS : completes
    USERS ||--o{ USER_IMAGES : owns
    USERS ||--o{ AUTH_SESSIONS : has
    CLASSES ||--o{ ASSIGNMENTS : contains
    ASSIGNMENTS ||--o{ SUBMISSIONS : receives
    USERS ||--o{ SUBMISSIONS : submits
    USERS ||--o{ SUBMISSIONS : reviews

    USERS {
        integer id PK
        varchar name
        varchar email UK
        text password_hash
        varchar role
        timestamp created_at
        timestamp updated_at
    }
    CLASSES {
        integer id PK
        varchar name
        text description
        date start_date
        date end_date
        timestamp created_at
        timestamp updated_at
    }
    CLASS_MENTORS {
        integer class_id PK,FK
        integer mentor_id PK,FK
    }
    CLASS_MEMBERS {
        integer id PK
        integer class_id FK
        integer member_id FK
        timestamp joined_at
    }
    LESSONS {
        integer id PK
        integer class_id FK
        varchar title
        text content
        integer order_index
        integer created_by FK
    }
    LESSON_PROGRESS {
        integer id PK
        integer lesson_id FK
        integer member_id FK
        timestamp completed_at
    }
    USER_IMAGES {
        integer id PK
        integer user_id FK
        text image_url
        timestamp created_at
    }
    AUTH_SESSIONS {
        uuid id PK
        integer user_id FK
        timestamp expires_at
        timestamp revoked_at
        timestamp created_at
    }
    ASSIGNMENTS {
        integer id PK
        integer class_id FK
        varchar title
        text description
        timestamp deadline
        numeric maximum_score
    }
    SUBMISSIONS {
        integer id PK
        integer assignment_id FK
        integer member_id FK
        text content
        varchar repository_url
        timestamp submitted_at
        numeric score
        text feedback
        timestamp reviewed_at
        integer reviewed_by FK
    }
```

## API chính đã triển khai

Các endpoint được mount từ `/`. Endpoint cần đăng nhập dùng header `Authorization: Bearer <accessToken>`.

| Nhóm | Endpoint | Quyền chính |
|---|---|---|
| Authentication | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | Register chỉ tạo Member; profile dùng Bearer; refresh/logout dùng cookie |
| User | `GET/POST /users`, `GET/PATCH/DELETE /users/:id` | Admin |
| Class | `GET /classes`, `GET /classes/:classId` | Admin xem tất cả; Member/mentor xem lớp có liên quan |
| Class | `POST /classes`, `PATCH/DELETE /classes/:classId` | Admin |
| ClassMember | `GET/POST /classes/:classId/members`, `DELETE /classes/:classId/members/:memberId` | Admin hoặc mentor xem danh sách; Admin thay đổi |
| Lesson | `GET/POST /classes/:classId/lessons`, `GET/PATCH/DELETE /lessons/:lessonId` | Mentor quản lý; mentor và Member đã tham gia xem |
| Progress | `POST /lessons/:lessonId/complete`, `GET /classes/:classId/progress` | Member đã tham gia lớp |
| Assignment | `GET/POST /classes/:classId/assignments`, `GET/PATCH/DELETE /assignments/:assignmentId` | Mentor lớp tạo/sửa/xóa; mentor và member trong lớp xem |
| Submission | `POST /assignments/:assignmentId/submissions`, `GET /assignments/:assignmentId/submissions/me`, `PATCH /submissions/:submissionId` | Member đã tham gia lớp; sửa trước deadline và trước khi được chấm |
| Submission | `GET /assignments/:assignmentId/submissions`, `PATCH /submissions/:submissionId/review` | Mentor được gán cho lớp |
| Upload ảnh | `POST /upload/users/:id/image`, `POST /upload/users/:id/images`, `DELETE /upload/users/:id/images/:imageId` | Cloudflare R2 |

Upload ảnh hiện chưa được gắn authentication/authorization hoặc kiểm tra quyền sở hữu user ID. Chỉ sử dụng các endpoint này trong môi trường đáng tin cậy cho đến khi kiểm tra quyền được bổ sung. Mỗi file tối đa 5 MB; chấp nhận JPEG, PNG, WebP và GIF.

Admin gán mentor bằng `PATCH /classes/:classId` với `{ "mentor_ids": [8] }` hoặc nhiều ID. Danh sách này thay thế toàn bộ phân công của lớp; `[]` bỏ toàn bộ mentor; không gửi field thì giữ nguyên phân công. Response lớp chứa `mentor_ids`. Body cũ `mentor_id: 8` vẫn được hiểu là `[8]`, `mentor_id: null` tương đương `[]`; không gửi cả hai field cùng lúc. Role user vẫn là ADMIN/MEMBER, quyền mentor phụ thuộc liên kết trong `class_mentors`. User đang được gán mentor phải được bỏ phân công trước khi xóa tài khoản (FK RESTRICT).

### JWT access token và refresh session

`POST /auth/login` trả `data.user` và `data.accessToken` trong JSON, đồng thời đặt refresh token vào cookie `refreshToken`. Cookie có `HttpOnly`, `SameSite=Strict`, `Path=/auth` và thời hạn theo `JWT_REFRESH_EXPIRES_IN`. Khi `NODE_ENV=production`, cookie bật `Secure`, nên API phải chạy qua HTTPS.

Access token chứa user ID, session ID và role (`ADMIN` hoặc `MEMBER`), với thời hạn khuyến nghị 300 giây (5 phút). `requireAuth` chỉ kiểm tra JWT và gắn `req.user = { id, role }`, không đọc session/user trong DB. Các truy vấn phục vụ nghiệp vụ vẫn chạy bình thường; riêng `/auth/me` đọc user một lần để trả profile mới nhất.

Các API `/users` và thao tác tạo/sửa/xóa lớp, thêm/xóa enrollment chạy thêm `requireActiveSession` trước khi kiểm tra role. Middleware này kiểm tra session và đọc user hiện tại trong DB, nên logout, xóa user hoặc hạ quyền Admin có hiệu lực ngay trên các API đó. Các API thông thường dùng role tại thời điểm cấp access token.

`POST /auth/refresh` và `POST /auth/logout` nhận cookie tự gửi từ client, không cần body hoặc dùng `{}`. Gửi `refreshToken` trong JSON body bị từ chối 400; thiếu cookie trả 401. Refresh kiểm tra session/user trong DB, lấy role mới nhất và chỉ trả access token mới, không gia hạn session/cookie. Logout thu hồi session và xóa cookie, chặn refresh ngay. Client cần xóa access token đang giữ; bản sao token cũ vẫn qua xác thực trên API thông thường đến khi hết hạn (tối đa 5 phút với cấu hình trên).

Khi nâng cấp từ token cũ chưa chứa role hoặc có TTL khác cấu hình mới, access token cũ sẽ nhận 401. Client có thể dùng refresh cookie còn hiệu lực để lấy token mới hoặc đăng nhập lại.

Frontend dùng `credentials: "include"` khi gọi login/refresh/logout:

```javascript
const response = await fetch("/auth/refresh", {
  method: "POST",
  credentials: "include",
});
const { data } = await response.json();
// Dùng data.accessToken làm Bearer cho các API cần đăng nhập.
```

Ví dụ trên dùng frontend/API cùng origin. Nếu khác origin, cần cấu hình CORS với origin cụ thể và credentials; app hiện chưa có cấu hình này. Cookie Strict yêu cầu frontend/API cùng site. Postman phải bật cookie jar; login tài khoản khác sẽ thay refresh cookie cùng host/path, nên login lại đúng tài khoản trước khi refresh/logout. Access token đã lưu riêng của tài khoản khác vẫn dùng được.

### Dùng Postman với Assignment/Submission

Import collection `postman/SGroup-Assignments-Submissions.postman_collection.json`. Đặt biến `baseUrl` (mặc định `http://localhost:3000`), chạy request đăng nhập để collection tự lưu access token, rồi chạy `Get my classes` để lấy `classId`. Collection tự lưu `assignmentId` và `submissionId` sau khi tạo mới; có sẵn request tạo/xem/sửa/xóa assignment, nộp/cập nhật bài và chấm bài. Nếu đang dùng Postman Web để gọi server local, chọn Postman Desktop Agent.

Để tạo dữ liệu demo cục bộ, `npm run db:seed` tạo các tài khoản `admin.demo@example.com`, `mentor.demo@example.com`, `member1.demo@example.com`, `member2.demo@example.com`, `member3.demo@example.com` với mật khẩu mặc định `SamplePassword123!`. Chỉ dùng thông tin đăng nhập mẫu ở môi trường local/dev.

### 4. Chạy server

```bash
npm start       # Chạy server
npm run dev     # Chạy với node --watch
```

Mặc định API chạy tại `http://localhost:3000`. Server kiểm tra JWT config và kết nối PostgreSQL khi khởi động.

## Cấu trúc thư mục

```text
src/
├── config/       # PostgreSQL, biến môi trường, Cloudflare R2
├── controller/   # Nhận request và tạo response
├── core/         # Các loại lỗi API
├── middleware/   # Authentication, validation, upload, error handler
├── repository/   # Truy vấn PostgreSQL
├── route/        # Khai báo endpoint
├── service/      # Business logic và phân quyền theo resource
├── utils/        # JWT, password, response, async helper
├── app.js
└── index.js
```

## Scripts

| Lệnh | Mô tả |
|---|---|
| `npm start` | Chạy API |
| `npm run dev` | Chạy API ở chế độ watch |
| `npm run db:seed` | Tạo dữ liệu học tập demo (cần schema đã có sẵn) |
| `npm test` | Chạy test phân quyền mentor, validation HTTP và factory với repository giả lập |

## Trạng thái

Đã có authentication, User, Class, ClassMentor, ClassMember, Lesson, LessonProgress, Assignment, Submission và upload ảnh. Refresh token dùng HttpOnly cookie; mentor được phân công qua bảng liên kết và có test tự động cho phân quyền/validation. Chưa có bộ test đầy đủ các chức năng hoặc integration test PostgreSQL/R2 tự động. Các file SQL khởi tạo/nâng cấp schema cần được chạy thủ công. Chưa có OpenAPI/Swagger hoặc health endpoint. Không có tài khoản Admin mặc định ngoài dữ liệu demo; đăng ký công khai chỉ tạo Member.
