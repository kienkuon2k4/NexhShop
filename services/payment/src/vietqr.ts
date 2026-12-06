/**
 * Chuỗi VietQR (chuẩn EMVCo của NAPAS) cho chuyển khoản nhanh 24/7 tới một tài khoản, kèm số tiền và nội dung.
 * Mọi ứng dụng ngân hàng ở Việt Nam quét được.
 */
const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`;

/** CRC-16/CCITT-FALSE (đa thức 0x1021, khởi tạo 0xFFFF), 4 ký tự hex in hoa. */
export function crc16(input: string) {
  let crc = 0xffff;
  for (const byte of Buffer.from(input, 'utf8')) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildVietQr({ bin, accountNumber, amount, description }: {
  bin: string; accountNumber: string; amount: number; description: string;
}) {
  const merchant = tlv('00', 'A000000727') + tlv('01', tlv('00', bin) + tlv('01', accountNumber)) + tlv('02', 'QRIBFTTA');
  const body = tlv('00', '01') + tlv('01', '12') + tlv('38', merchant) + tlv('53', '704') + tlv('54', String(amount))
    + tlv('58', 'VN') + tlv('62', tlv('08', description)) + '6304';
  return body + crc16(body);
}
