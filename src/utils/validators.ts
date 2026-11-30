/**
 * Bộ thư viện kiểm tra tính hợp lệ dữ liệu đầu vào (Input Validators)
 * Chuẩn hóa định dạng Email, Số điện thoại Việt Nam, Họ và tên, Địa chỉ, CCCD/MST, v.v.
 */

// Regex kiểm tra địa chỉ Email chuẩn RFC 5322
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// Regex số điện thoại di động Việt Nam (10 số, đầu số hợp lệ của Viettel, Vina, Mobi, Vietnamobile, Itelecom)
// Hỗ trợ đầu số: 03x, 05x, 07x, 08x, 09x hoặc tiền tố +84 / 84
const VN_PHONE_REGEX = /^(?:0|\+?84)(?:3[2-9]|5[2689]|7[06-9]|8[1-9]|9[0-9])[0-9]{7}$/;

// Regex họ tên tiếng Việt (hỗ trợ Unicode chữ cái tiếng Việt cả chữ hoa và chữ thường, dấu cách, không chứa số hoặc ký tự đặc biệt)
const VN_NAME_REGEX = /^[\p{L}\s]{2,60}$/u;

// Regex CCCD (12 chữ số), CMND cũ (9 chữ số), Mã số thuế (10 chữ số hoặc 13 chữ số có/không có dấu gạch)
const TAX_OR_CCCD_REGEX = /^(?:\d{9}|\d{12}|\d{10}|\d{13}|\d{10}-\d{3})$/;

export type ValidationResult = {
  isValid: boolean;
  message?: string;
};

/**
 * 1. Kiểm tra định dạng Email
 */
export function validateEmail(email: string): ValidationResult {
  const trimmed = email?.trim() ?? '';
  if (!trimmed) {
    return { isValid: false, message: 'Địa chỉ email không được để trống.' };
  }
  if (trimmed.length > 100) {
    return { isValid: false, message: 'Địa chỉ email quá dài (tối đa 100 ký tự).' };
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return { 
      isValid: false, 
      message: 'Địa chỉ email không đúng định dạng chuẩn (Ví dụ: tenban@gmail.com).' 
    };
  }
  return { isValid: true };
}

/**
 * 2. Kiểm tra định dạng Số điện thoại Việt Nam
 */
export function validatePhone(phone: string): ValidationResult {
  const cleaned = (phone ?? '').replace(/[\s.-]/g, '');
  if (!cleaned) {
    return { isValid: false, message: 'Số điện thoại không được để trống.' };
  }
  if (!VN_PHONE_REGEX.test(cleaned)) {
    return { 
      isValid: false, 
      message: 'Số điện thoại phải gồm 10 chữ số và bắt đầu bằng các đầu số hợp lệ của Việt Nam (03, 05, 07, 08, 09).' 
    };
  }
  return { isValid: true };
}

/**
 * 3. Kiểm tra Họ và tên
 */
export function validateFullName(name: string): ValidationResult {
  const trimmed = name?.trim() ?? '';
  if (!trimmed) {
    return { isValid: false, message: 'Họ và tên không được để trống.' };
  }
  if (trimmed.length < 2) {
    return { isValid: false, message: 'Họ và tên phải có tối thiểu 2 ký tự.' };
  }
  if (trimmed.length > 60) {
    return { isValid: false, message: 'Họ và tên không được vượt quá 60 ký tự.' };
  }
  if (!VN_NAME_REGEX.test(trimmed)) {
    return { 
      isValid: false, 
      message: 'Họ và tên chỉ được chứa chữ cái tiếng Việt và khoảng trắng, không chứa số hoặc ký tự đặc biệt.' 
    };
  }
  return { isValid: true };
}

/**
 * 4. Kiểm tra địa chỉ chi tiết (Số nhà, tên đường)
 */
export function validateAddressLine(address: string): ValidationResult {
  const trimmed = address?.trim() ?? '';
  if (!trimmed) {
    return { isValid: false, message: 'Địa chỉ chi tiết không được để trống.' };
  }
  if (trimmed.length < 5) {
    return { isValid: false, message: 'Địa chỉ chi tiết quá ngắn (tối thiểu 5 ký tự, bao gồm số nhà và tên đường).' };
  }
  if (trimmed.length > 150) {
    return { isValid: false, message: 'Địa chỉ chi tiết không được vượt quá 150 ký tự.' };
  }
  // Không được toàn là số hoặc toàn ký tự đặc biệt
  if (/^[0-9\s,.-]+$/.test(trimmed)) {
    return { isValid: false, message: 'Địa chỉ chi tiết phải bao gồm cả tên đường/phố, không chỉ có số.' };
  }
  return { isValid: true };
}

/**
 * 5. Kiểm tra Quận/Huyện, Phường/Xã
 */
export function validateAdministrativeArea(area: string, fieldName = 'Khu vực'): ValidationResult {
  const trimmed = area?.trim() ?? '';
  if (!trimmed) {
    return { isValid: false, message: `${fieldName} không được để trống.` };
  }
  if (trimmed.length < 2) {
    return { isValid: false, message: `${fieldName} phải có tối thiểu 2 ký tự.` };
  }
  if (trimmed.length > 60) {
    return { isValid: false, message: `${fieldName} không được vượt quá 60 ký tự.` };
  }
  return { isValid: true };
}

/**
 * 6. Kiểm tra Mã số thuế hoặc CCCD
 */
export function validateTaxOrCitizenId(id: string): ValidationResult {
  const cleaned = (id ?? '').replace(/\s/g, '');
  if (!cleaned) {
    return { isValid: false, message: 'Mã số thuế hoặc CCCD không được để trống.' };
  }
  if (!TAX_OR_CCCD_REGEX.test(cleaned)) {
    return { 
      isValid: false, 
      message: 'Mã số thuế hoặc CCCD không đúng định dạng (CCCD gồm 12 chữ số, hoặc MST gồm 10-13 chữ số).' 
    };
  }
  return { isValid: true };
}

/**
 * 7. Kiểm tra Tên gian hàng (Shop Name)
 */
export function validateShopName(name: string): ValidationResult {
  const trimmed = name?.trim() ?? '';
  if (!trimmed) {
    return { isValid: false, message: 'Tên gian hàng không được để trống.' };
  }
  if (trimmed.length < 3) {
    return { isValid: false, message: 'Tên gian hàng phải có tối thiểu 3 ký tự.' };
  }
  if (trimmed.length > 60) {
    return { isValid: false, message: 'Tên gian hàng không được vượt quá 60 ký tự.' };
  }
  // Không chứa các thẻ HTML hoặc ký tự nhạy cảm nguy hiểm
  if (/[<>{}[\]\\^~`]/.test(trimmed)) {
    return { isValid: false, message: 'Tên gian hàng chứa ký tự không hợp lệ.' };
  }
  return { isValid: true };
}

/**
 * 7b. Kiểm tra Mô tả gian hàng (Shop Description)
 */
export function validateShopDescription(desc: string): ValidationResult {
  const trimmed = desc?.trim() ?? '';
  if (!trimmed) {
    return { isValid: false, message: 'Mô tả gian hàng không được để trống.' };
  }
  if (trimmed.length < 10) {
    return { isValid: false, message: 'Mô tả gian hàng phải có tối thiểu 10 ký tự.' };
  }
  if (trimmed.length > 500) {
    return { isValid: false, message: 'Mô tả gian hàng không được vượt quá 500 ký tự.' };
  }
  if (/[<>{}[\]\\^~`]/.test(trimmed)) {
    return { isValid: false, message: 'Mô tả gian hàng chứa ký tự không hợp lệ.' };
  }
  return { isValid: true };
}

/**
 * 7c. Kiểm tra Giờ mở / đóng cửa
 */
export function validateOperatingHours(openTime?: string, closeTime?: string): ValidationResult {
  if (!openTime || !closeTime) {
    return { isValid: false, message: 'Vui lòng chọn đầy đủ giờ mở cửa và giờ đóng cửa của shop.' };
  }
  if (openTime === closeTime) {
    return { isValid: false, message: 'Giờ mở cửa và đóng cửa không được trùng nhau.' };
  }
  return { isValid: true };
}

/**
 * 8. Kiểm tra Tiêu đề sản phẩm
 */
export function validateProductTitle(title: string): ValidationResult {
  const trimmed = title?.trim() ?? '';
  if (!trimmed) {
    return { isValid: false, message: 'Tên sản phẩm không được để trống.' };
  }
  if (trimmed.length < 5) {
    return { isValid: false, message: 'Tên sản phẩm phải có tối thiểu 5 ký tự.' };
  }
  if (trimmed.length > 250) {
    return { isValid: false, message: 'Tên sản phẩm không được vượt quá 250 ký tự.' };
  }
  return { isValid: true };
}

/**
 * 9. Kiểm tra Giá sản phẩm
 */
export function validatePrice(price: number | string): ValidationResult {
  const num = typeof price === 'number' ? price : parseFloat(price);
  if (isNaN(num) || !isFinite(num)) {
    return { isValid: false, message: 'Giá bán phải là một con số hợp lệ.' };
  }
  if (num < 1000) {
    return { isValid: false, message: 'Giá bán tối thiểu là 1.000 VNĐ.' };
  }
  if (num > 500000000) {
    return { isValid: false, message: 'Giá bán tối đa là 500.000.000 VNĐ.' };
  }
  return { isValid: true };
}

/**
 * 10. Kiểm tra Tồn kho
 */
export function validateStock(stock: number | string): ValidationResult {
  const num = typeof stock === 'number' ? stock : Number(stock);
  if (!Number.isSafeInteger(num) || num < 0) {
    return { isValid: false, message: 'Số lượng tồn kho phải là số nguyên không âm (≥ 0).' };
  }
  if (num > 1000000) {
    return { isValid: false, message: 'Số lượng tồn kho tối đa là 1.000.000 sản phẩm.' };
  }
  return { isValid: true };
}
