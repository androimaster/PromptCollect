# Prompt Collect · 프롬프트 갤러리

3번 COLLECT 디자인을 기반으로 한 HTML / CSS / JavaScript 정적 사이트입니다. Supabase Auth·Postgres·Storage에 연결됩니다. 번들 빌드 없이 GitHub Pages에서 동작합니다.

## 실행

```sh
npm start
```

http://127.0.0.1:5173/ 에서 확인합니다. 기존 3개 디자인 프로토타입은 `/designs/`에 별도 보관했습니다. 루트 페이지는 실제 데이터만 표시하므로 등록된 게시물이 없으면 빈 갤러리가 표시됩니다.

## 구현 기능

- 생성일과 ID를 커서로 사용해 20개씩 추가 조회하는 무한 스크롤. 동시에 여러 요청을 보내지 않으며 검색·필터·정렬 변경 시 이전 요청 결과를 무시합니다.
- 네트워크 오류 시 재시도 / 수동 더 불러오기 버튼.
- Google 로그인. 비로그인 방문자는 제목과 이미지 메타데이터만 조회할 수 있습니다. 프롬프트 본문은 인증된 Google 사용자만 조회합니다.
- 제목 → 이미지 Drag & Drop → 프롬프트 순서의 등록 레이어. 이미지 10MB 제한, JPG/PNG/WebP/GIF/AVIF 지원.
- `trim()` 후 프롬프트 최소 5자 검사. 유니코드 공백 및 글자 수 검사를 DB에도 적용했습니다.
- 로그인한 작성자에게만 수정 버튼 표시. DB RLS에서도 소유권 확인.
- 프롬프트·공개 메타데이터는 RPC 트랜잭션으로 함께 저장합니다. 등록/수정 로그도 DB 트리거로 기록합니다.
- 클립보드 복사 성공 후 `copy_history`에 `id`, `gmail`, `prompt_id`, `prompt_title`, `copied_at`을 저장합니다. 추가 `user_id`로 접근을 제한합니다.
- Gmail, 사용자 ID, 제목 스냅샷, 복사일시는 DB에서 설정합니다. 프런트엔드가 지정할 수 없습니다. `copied_at`은 서버가 성공한 복사 이벤트를 수신한 시각입니다.
- 복사 후 이력 저장이 실패하면 경고와 재시도 버튼을 표시합니다. 같은 UUID로 재시도해 중복을 방지합니다. 재시도 대기열은 탭의 sessionStorage에 저장하고 동일 사용자 로그인 후 재전송합니다. 브라우저 탭을 닫으면 미저장 이벤트는 유실될 수 있습니다.
- 내 활동 기록에서 최근 50개의 등록·수정·복사 기록을 한국 시간으로 확인합니다. 다른 사용자의 Gmail/기록은 조회할 수 없습니다.

클립보드 복사와 원격 DB 저장은 하나의 원자적 트랜잭션으로 묶을 수 없으므로 네트워크 장애 시 별도 재시도를 사용합니다. 브라우저가 실제 클립보드 쓰기 성공을 보고한 이벤트만 기록합니다.

## Supabase 상태 및 남은 설정

제공된 프로젝트에 테이블, RPC, 트리거, RLS, 버킷 접근 정책을 적용했습니다. `supabase/schema.sql`은 새 프로젝트 재현용 SQL이며, 이미 적용된 프로젝트에 다시 실행하지 않습니다. 브라우저에 전달하는 키는 공개용 publishable key뿐입니다.

Google Provider를 활성화했고, Google Cloud 콜백 URI와 Supabase 사이트 복귀 주소를 확인했습니다. 브라우저에서 Google 로그인 후 로그아웃 버튼으로 바뀌는 것까지 검증했습니다. 재현 시 아래 설정을 사용합니다.

1. Google Cloud에서 웹 애플리케이션 OAuth Client ID/Secret을 생성합니다.
2. Google의 승인된 리디렉션 URI에 `https://pakdeqbcxtmrmwltnbnw.supabase.co/auth/v1/callback`을 추가합니다.
3. Supabase Authentication → Sign In / Providers → Google에서 ID/Secret을 설정하고 활성화합니다. Secret은 저장소에 넣지 않습니다.
4. Supabase URL Configuration에서 Site URL을 `https://androimaster.github.io/PromptCollect/`로 설정하고 Redirect URLs에 같은 주소 및 `http://127.0.0.1:5173/`를 추가합니다.
5. 실제 배포 URL이 다르면 Site URL / Redirect URLs도 변경합니다.

클라이언트는 앱의 현재 디렉터리 URL로 OAuth 복귀하므로 GitHub Pages의 저장소 하위 경로를 지원합니다.

## 배포

`.github/workflows/pages.yml`은 `main` push 시 공개 정적 파일만 패키징해 Pages에 배포합니다. GitHub 저장소 Settings → Pages → Source에서 GitHub Actions를 선택합니다. 운영 주소: https://androimaster.github.io/PromptCollect/ · main 변경 시 GitHub Actions로 자동 배포합니다.

## 검증

```sh
npm test
node --check app.js
```

페이지 분할, 최종 페이지, 동시 요청 차단, 이전 요청 무시, 실패 후 재시도, 입력 검증 테스트 통과. 실제 DB에서는 임시 트랜잭션을 롤백하는 방식으로 등록/수정/복사 이력, 사용자 소유권, 비로그인 개인정보 차단을 검증했습니다. Supabase 보안 advisory 0건을 확인했습니다. 브라우저에서 빈 갤러리 로드 및 비로그인 등록 제한을 확인했습니다. 실제 Google 계정 로그인·이미지 업로드·클립보드→이력 전체 브라우저 흐름은 Google Provider 활성화 후 검증해야 합니다.

외부 리소스: 버전 고정 Supabase JS SDK (`esm.sh`, 2.119.0), Google Fonts. DB 비밀번호나 service-role 키는 코드에 포함하지 않습니다.

## 링크 입력란 추가 (2026-12-18)

등록/수정 폼에 선택 항목인 링크를 프롬프트 위에 추가했습니다. HTTP/HTTPS URL을 허용하며 수정 시 기존 값을 복원합니다. 3개 시안에도 반영했습니다. 기존 프로젝트용 변경 SQL은 `supabase/add_prompt_link.sql`입니다. 프로젝트 재개 후 이 변경 SQL을 원격 DB에 적용했습니다. `schema.sql`은 링크를 포함한 새 프로젝트 전체 스키마입니다.

## COLLECT 디자인과 이미지 클릭

3번 COLLECT 디자인을 실제 사이트의 기본 디자인으로 적용했습니다. 카드 이미지에 HTTP(S) 링크가 있으면 `target="_blank"` / `rel="noopener noreferrer"`로 새 탭을 엽니다. 링크가 없으면 원본 이미지를 비율에 맞춰 크게 표시하는 모달을 엽니다. 닫기 버튼, Esc, 바깥 배경 클릭으로 닫으며 키보드 포커스를 복원합니다. 비로그인 사용자도 사용 가능합니다. 실제 사이트와 기존 디자인 시안이 `image-viewer.js`를 공유하며 Pages 배포에도 포함됩니다. 브라우저에서 두 클릭 분기를 확인했습니다.

## Google 로그인 개선

Google Cloud 승인 리디렉션 URI는 사이트 주소가 아닌 `https://pakdeqbcxtmrmwltnbnw.supabase.co/auth/v1/callback`입니다. Google → Supabase → PromptCollect 복귀 후 로그인 상태 전환을 확인했습니다. 프런트엔드는 PKCE와 앱 전용 인증 저장 키를 사용합니다. Google 로고가 있는 둥근 로그인 버튼, 연결 중 표시, 로그인 후 계정 이니셜, 로그인 실패 안내를 추가했습니다.
