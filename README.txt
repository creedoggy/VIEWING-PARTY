BaseballTube Local v2 — 채널 등록 기능
======================================

주요 변경
---------
- 야구 외 분야 채널도 등록할 수 있습니다.
- 채널 관리 메뉴에서 YouTube 채널 URL을 붙여넣으면 채널 ID를 서버가 자동으로 찾습니다.
- 카테고리를 선택해 등록하면 공개 YouTube RSS 피드에서 최신 업로드 영상을 가져옵니다.
- 채널 등록 목록은 브라우저 localStorage에 저장됩니다.
- 즐겨찾기, 시청 기록, 검색, 쇼츠 필터, YouTube 임베드 플레이어를 유지합니다.

배포 (권장: Netlify)
--------------------
이 버전은 채널 URL 확인 및 RSS 수집을 위해 Netlify Function을 포함합니다.
정적 파일만 올리는 방식으로는 채널 자동 등록 기능이 작동하지 않습니다.

1. 이 폴더 전체를 GitHub 저장소에 업로드하거나 Netlify에 Functions가 포함된 프로젝트로 배포합니다.
2. Netlify 사이트의 Build settings에서 Publish directory는 "."로, Functions directory는 "netlify/functions"로 설정합니다.
3. 배포 후 사이트의 '채널 관리' 메뉴에서 채널 URL을 입력합니다.

로컬 실행
---------
정적 화면과 샘플 영상은 Python 서버로 볼 수 있지만, Netlify Functions는 Netlify 환경에서만 기본 동작합니다.
로컬에서 채널 자동 등록까지 테스트하려면 Netlify CLI와 Node.js 환경이 필요합니다.

주의
----
- 채널은 공개 YouTube RSS 피드에서 제공되는 최신 업로드를 표시합니다. RSS는 전체 과거 영상 목록이나 모든 메타데이터를 제공하지 않습니다.
- YouTube의 응답 정책/접속 제한에 따라 채널 확인 또는 피드 수집이 실패할 수 있습니다.
- YouTube 영상 재생은 youtube-nocookie.com 임베드를 사용하며, 소유자 설정이나 계정/지역 제한을 우회하지 않습니다.
- 채널 등록 정보는 해당 브라우저에 저장됩니다. 다른 기기와 자동 동기화되지 않습니다.
