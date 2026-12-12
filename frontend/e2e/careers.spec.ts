import { test, expect, type Page } from '@playwright/test';

const MOCK_BACKEND_URL = 'http://localhost:4010';

async function setScenario(
  scenario: 'ok' | 'empty' | 'error' | 'slow' | 'rate_limit',
) {
  await fetch(`${MOCK_BACKEND_URL}/__mock/scenario`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario }),
  });
}

async function resetMockBackend() {
  await fetch(`${MOCK_BACKEND_URL}/__mock/reset`, {
    method: 'POST',
  });
}

test.describe('Careers Portal E2E Flow', () => {
  test.beforeEach(async () => {
    await resetMockBackend();
  });

  test.afterEach(async () => {
    await resetMockBackend();
  });

  const role = 'Senior Frontend Engineer';
  const hr = 'Chuyên viên Tuyển dụng & HRBP';
  const loadError =
    'Không thể tải danh sách việc làm từ máy chủ. Vui lòng thử lại sau.';
  const apply = (page: Page) =>
    page.getByRole('button', { name: 'Ứng tuyển ngay' }).first();
  const form = (page: Page) =>
    page.getByRole('region', { name: 'Biểu mẫu ứng tuyển' });
  const submit = (page: Page) =>
    form(page).getByRole('button', { name: 'Gửi hồ sơ ứng tuyển' });
  const open = async (page: Page) => {
    await page.goto('/careers');
    await apply(page).click();
    await expect(
      page.getByRole('heading', { name: 'Mô tả công việc' }),
    ).toBeVisible();
    await expect(form(page)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  const fill = async (page: Page) => {
    await form(page)
      .getByLabel(/Họ và tên/)
      .fill('Ứng Viên Mẫu');
    await form(page)
      .getByLabel(/Email liên hệ/)
      .fill('test@example.invalid');
    await form(page)
      .getByLabel(/Số điện thoại/)
      .fill('0901234567');
  };
  const attach = async (page: Page) => {
    const pdfPage = await page.context().newPage();
    await pdfPage.setContent(
      '<h1>Test Candidate</h1><p>test@example.invalid</p><p>Frontend Developer using TypeScript and React</p>',
    );
    const buffer = await pdfPage.pdf();
    await pdfPage.close();
    await page
      .getByLabel('Tải lên tệp CV PDF')
      .setInputFiles({ name: 'test.pdf', mimeType: 'application/pdf', buffer });
  };

  test('SSR hiển thị việc đang tuyển và loại trừ vị trí đã đóng', async ({
    page,
  }) => {
    const response = await page.goto('/careers');
    expect(await response?.text()).toContain(role);
    await expect(
      page.getByRole('heading', { name: /Tìm việc IT/ }),
    ).toBeVisible();
    await expect(page.getByText(role)).toBeVisible();
    await expect(page.getByText(hr)).toBeVisible();
    await expect(page.getByText('Vị trí đã đóng')).toHaveCount(0);
  });

  test('Lọc phòng ban, tìm không dấu và đặt lại bộ lọc', async ({ page }) => {
    await page.goto('/careers');
    await page.getByLabel('Phòng ban', { exact: true }).selectOption('Nhân sự');
    await expect(page.getByText(hr)).toBeVisible();
    await expect(page.getByText(role)).toHaveCount(0);
    await page.getByRole('button', { name: 'Xóa tất cả bộ lọc' }).click();
    await page.getByLabel('Từ khóa việc làm').fill('chuyen vien tuyen dung');
    await expect(page.getByText(hr)).toBeVisible();
    await expect(page.getByText(role)).toHaveCount(0);
    await page.getByLabel('Từ khóa việc làm').fill('frontend');
    await expect(page.getByText(role)).toBeVisible();
    await expect(page.getByText(hr)).toHaveCount(0);
  });

  test('Biểu mẫu trống, chặn thiếu thông tin và thiếu PDF', async ({
    page,
  }) => {
    await open(page);
    await expect(page.getByLabel(/Họ và tên/)).toHaveValue('');
    await submit(page).click();
    await expect(page.getByLabel(/Họ và tên/)).toBeFocused();
    await fill(page);
    await submit(page).click();
    await expect(form(page).getByRole('alert')).toContainText(
      'Vui lòng đính kèm',
    );
  });

  test('Kiểm tra PDF trên máy, chỉ điền khi yêu cầu, gửi hồ sơ hợp lệ', async ({
    page,
  }) => {
    await open(page);
    await attach(page);
    await expect(page.getByText(/Đọc được văn bản/)).toBeVisible();
    await expect(page.getByText(/Từ khóa trong CV/)).toContainText('2/4');
    await expect(page.getByLabel(/Email liên hệ/)).toHaveValue('');
    await page.getByLabel(/Họ và tên/).fill('Ứng viên mẫu');
    await page.getByRole('button', { name: /Điền ô trống/ }).click();
    await expect(page.getByLabel(/Họ và tên/)).toHaveValue('Ứng viên mẫu');
    await expect(page.getByLabel(/Email liên hệ/)).toHaveValue(
      'test@example.invalid',
    );
    await page.getByLabel(/Số điện thoại/).fill('0901234567');
    await submit(page).click();
    await expect(
      page.getByText('Nộp Hồ Sơ Ứng Tuyển Thành Công!'),
    ).toBeVisible();
  });

  test('Lỗi 409 hiển thị trong biểu mẫu và không hiện toast', async ({
    page,
  }) => {
    await open(page);
    await fill(page);
    await attach(page);
    await submit(page).click();
    await expect(
      page.getByText('Nộp Hồ Sơ Ứng Tuyển Thành Công!'),
    ).toBeVisible();
    await page.reload();
    await fill(page);
    await attach(page);
    await submit(page).click();
    await expect(form(page).getByRole('alert')).toContainText(
      'Bạn đã nộp hồ sơ ứng tuyển vào vị trí này rồi.',
    );
    await expect(page.locator('[role="status"].fixed')).toHaveCount(0);
  });

  test('Lỗi SSR hiển thị nút thử lại', async ({ page }) => {
    await setScenario('error');
    await page.goto('/careers');
    await expect(page.getByText(loadError)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();
  });
  test('Thử lại sau khi máy chủ phục hồi', async ({ page }) => {
    await setScenario('error');
    await page.goto('/careers');
    await expect(page.getByText(loadError)).toBeVisible();
    await setScenario('ok');
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.getByText(role)).toBeVisible();
    await expect(page.getByText(loadError)).toHaveCount(0);
  });
  test('Danh sách trống khi không còn việc đang tuyển', async ({ page }) => {
    await setScenario('empty');
    await page.goto('/careers');
    await expect(
      page.getByText('Hiện chưa có vị trí nào đang mở tuyển'),
    ).toBeVisible();
    await expect(apply(page)).toHaveCount(0);
  });
  test('Lỗi 429 thông báo chờ và giữ lại dữ liệu đã nhập', async ({ page }) => {
    await open(page);
    await setScenario('rate_limit');
    await fill(page);
    await attach(page);
    await submit(page).click();
    await expect(form(page).getByRole('alert')).toContainText(
      'Bạn thao tác quá nhanh',
    );
    await expect(page.getByLabel(/Email liên hệ/)).toHaveValue(
      'test@example.invalid',
    );
  });
  test('Vẫn tải được việc làm khi API phản hồi chậm', async ({ page }) => {
    await setScenario('slow');
    await page.goto('/careers');
    await expect(page.getByText(role)).toBeVisible();
    await expect(page.getByText(hr)).toBeVisible();
  });
  test('Trang danh sách và chi tiết không tràn ngang', async ({ page }) => {
    await page.goto('/careers');
    for (const screen of ['list', 'detail']) {
      if (screen === 'detail') {
        await apply(page).click();
        await expect(form(page)).toBeVisible();
      }
      for (const width of [1280, 1024, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 830 });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
      }
    }
  });
  test('Bàn phím chuyển đến biểu mẫu trong trang và quay về mô tả', async ({
    page,
  }) => {
    await open(page);
    await apply(page).focus();
    await page.keyboard.press('Enter');
    await expect(form(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Tải lên tệp CV PDF')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel(/Họ và tên/)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel(/Số điện thoại/)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel(/Email liên hệ/)).toBeFocused();
    await page.getByRole('button', { name: 'Xem lại mô tả công việc' }).click();
    await expect(page.locator('#job-detail-overview')).toBeInViewport();
  });
});
