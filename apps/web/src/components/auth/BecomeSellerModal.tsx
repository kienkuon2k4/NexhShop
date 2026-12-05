'use client';

import React, { useState } from 'react';
import { 
  X, 
  Store, 
  CheckCircle2, 
  ShieldCheck, 
  ArrowRight, 
  Sparkles, 
  AlertCircle, 
  Clock, 
  FileText, 
  MapPin, 
  Tag 
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ShopRegistrationRequest } from '@/types';
import { 
  validateShopName, 
  validateShopDescription,
  validateOperatingHours,
  validatePhone, 
  validateTaxOrCitizenId, 
  validateAddressLine 
} from '@/utils/validators';

interface BecomeSellerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
}

export const BecomeSellerModal: React.FC<BecomeSellerModalProps> = ({
  isOpen,
  onClose,
  onSubmitted
}) => {
  const { currentUser, submitShopRegistration } = useAuth();

  const [formData, setFormData] = useState<ShopRegistrationRequest>({
    shopName: '',
    description: '',
    category: 'giadung',
    phone: '',
    taxOrId: '',
    address: '',
    openTime: '08:00',
    closeTime: '22:00'
  });

  const [isSuccessStep, setIsSuccessStep] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Làm sạch dữ liệu mỗi lần mở modal (chỉ lúc mở, không xóa dữ liệu đang nhập khi phiên được tải lại)
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setFormData({
        shopName: '',
        description: '',
        category: 'giadung',
        phone: currentUser?.phone || '',
        taxOrId: '',
        address: '',
        openTime: '08:00',
        closeTime: '22:00'
      });
      setIsSuccessStep(false);
      setErrorMsg('');
    }
  }

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg('');

    // 1. Kiểm tra tên gian hàng
    const shopNameCheck = validateShopName(formData.shopName);
    if (!shopNameCheck.isValid) {
      setErrorMsg(shopNameCheck.message || 'Tên gian hàng không hợp lệ.');
      return;
    }

    // 2. Kiểm tra mô tả gian hàng
    const descCheck = validateShopDescription(formData.description || '');
    if (!descCheck.isValid) {
      setErrorMsg(descCheck.message || 'Mô tả gian hàng không hợp lệ.');
      return;
    }

    // 3. Kiểm tra giờ mở / đóng cửa
    const hoursCheck = validateOperatingHours(formData.openTime, formData.closeTime);
    if (!hoursCheck.isValid) {
      setErrorMsg(hoursCheck.message || 'Giờ mở / đóng cửa không hợp lệ.');
      return;
    }

    // 4. Kiểm tra số điện thoại
    const phoneCheck = validatePhone(formData.phone);
    if (!phoneCheck.isValid) {
      setErrorMsg(phoneCheck.message || 'Số điện thoại không hợp lệ.');
      return;
    }

    // 5. Kiểm tra CCCD / MST
    const taxCheck = validateTaxOrCitizenId(formData.taxOrId);
    if (!taxCheck.isValid) {
      setErrorMsg(taxCheck.message || 'Mã số thuế hoặc CCCD không đúng định dạng.');
      return;
    }

    // 6. Kiểm tra địa chỉ kho lấy hàng
    const addressCheck = validateAddressLine(formData.address);
    if (!addressCheck.isValid) {
      setErrorMsg(addressCheck.message || 'Địa chỉ kho lấy hàng không hợp lệ.');
      return;
    }

    // Server kiểm tra lại toàn bộ (tên shop trùng, đã có hồ sơ chờ duyệt...).
    setIsSubmitting(true);
    try {
      await submitShopRegistration(formData);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Không gửi được hồ sơ. Vui lòng thử lại.');
      return;
    } finally {
      setIsSubmitting(false);
    }
    setIsSuccessStep(true);
    if (onSubmitted) {
      onSubmitted();
    }
  };

  const handleFinish = () => {
    setIsSuccessStep(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full overflow-hidden text-xs max-h-[92vh] flex flex-col">
        
        {/* Header Modal */}
        <div className="bg-gradient-to-r from-[#273142] to-[#1f2735] text-white p-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center font-black shadow-md">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-white">Đăng Ký Mở Gian Hàng Bán Hàng</h3>
              <p className="text-slate-300 text-[11px]">Trở thành đối tác bán hàng chính thức trên NextShop</p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="w-8 h-8 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1">
          {isSuccessStep ? (
            /* BƯỚC THÔNG BÁO HOÀN TẤT NỘP HỒ SƠ */
            <div className="p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-lg font-black text-slate-900">Nộp Hồ Sơ Đăng Ký Mở Shop Thành Công!</h4>
                <p className="text-slate-500 mt-1 max-w-sm mx-auto text-xs leading-relaxed">
                  Cảm ơn bạn đã đăng ký mở gian hàng <strong>“{formData.shopName}”</strong>. Hồ sơ của bạn đã được chuyển đến Quản Trị Viên sàn để thẩm duyệt.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-left text-xs text-amber-900 space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-amber-950">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span>Quy trình thẩm định gian hàng:</span>
                </div>
                <p>
                  1. Hệ thống NextShop kiểm tra mã số thuế/CCCD và địa chỉ kho lấy hàng.<br />
                  2. Quản Trị Viên (Admin) phê duyệt hồ sơ trong Cổng Quản Trị Sàn.<br />
                  3. Khi được duyệt, tài khoản của bạn sẽ tự động nâng cấp thành <strong>Người Bán (SELLER)</strong> và kích hoạt Kênh Người Bán.
                </p>
              </div>

              <button
                onClick={handleFinish}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl shadow-md transition cursor-pointer"
              >
                Đã hiểu, quay về Sàn
              </button>
            </div>
          ) : (
            /* FORM NHẬP THÔNG TIN MỞ GIAN HÀNG */
            <>
              {/* Benefits bar */}
              <div className="bg-amber-50/80 border-b border-amber-100 p-3 flex items-center justify-around text-amber-900 text-[11px] font-semibold shrink-0">
                <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Miễn phí mở shop</span>
                <span className="flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-blue-600" /> Kho NextPass 2H</span>
                <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Tiếp cận 2M+ khách</span>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                {errorMsg && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-700 font-bold text-xs flex items-center gap-2 animate-in fade-in duration-200">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Tài khoản nộp đơn:</label>
                  <div className="p-2.5 rounded-xl bg-slate-100 font-medium text-slate-700 text-xs">
                    {currentUser ? `${currentUser.name} (${currentUser.email})` : 'customer@nextshop.vn'}
                  </div>
                </div>

                {/* 1. Tên gian hàng */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Tên gian hàng / Shop Name *
                  </label>
                  <input 
                    type="text" 
                    required
                    value={formData.shopName}
                    onChange={(e) => setFormData({ ...formData, shopName: e.target.value })}
                    placeholder="VD: Gia Dụng & Bếp Xanh Việt, NextStreet Sneaker Hub..." 
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 outline-none font-medium text-slate-900 bg-slate-50 focus:bg-white transition"
                  />
                </div>

                {/* 2. Mô tả shop */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-amber-600" />
                      <span>Mô tả shop / Giới thiệu gian hàng *</span>
                    </label>
                    <span className={`text-[10px] font-bold ${
                      (formData.description?.length || 0) > 500 ? 'text-rose-600' : 'text-slate-400'
                    }`}>
                      {formData.description?.length || 0}/500 ký tự
                    </span>
                  </div>
                  <textarea 
                    rows={3}
                    required
                    value={formData.description || ''}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Giới thiệu thế mạnh sản phẩm, nguồn gốc xuất xứ, cam kết bảo hành và dịch vụ hậu mãi của gian hàng..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 outline-none font-medium text-slate-800 bg-slate-50 focus:bg-white transition text-xs leading-relaxed"
                  />
                </div>

                {/* 3. Ngành hàng chính (select) & Số điện thoại */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1 flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-amber-600" />
                      <span>Ngành hàng kinh doanh (Select) *</span>
                    </label>
                    <select 
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-amber-400 outline-none font-bold text-slate-900 bg-white cursor-pointer"
                    >
                      <option value="giadung">🍳 Gia Dụng & Đời Sống</option>
                      <option value="thoitrang">👗 Thời Trang & Sneaker</option>
                      <option value="dientu">📱 Thiết Bị Điện Tử & Công Nghệ</option>
                      <option value="phukien">🎒 Balo, Túi Xách & Tiện Ích</option>
                      <option value="mypham">💄 Mỹ Phẩm & Chăm Sóc Sắc Đẹp</option>
                      <option value="mebe">🍼 Mẹ & Bé</option>
                      <option value="bachhoa">🛒 Thực Phẩm & Bách Hóa Tiêu Dùng</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Số điện thoại liên hệ hotline *
                    </label>
                    <input 
                      type="tel" 
                      required
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="VD: 0988xxxxxx (10 chữ số)" 
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-amber-400 outline-none font-medium text-slate-900 bg-slate-50 focus:bg-white transition"
                    />
                  </div>
                </div>

                {/* 4. Giờ mở / đóng cửa */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center gap-1.5 text-slate-700 font-bold text-xs">
                    <Clock className="w-4 h-4 text-indigo-600" />
                    <span>Giờ Mở / Đóng Cửa Của Shop *</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-slate-500 text-[10px] block mb-1 font-semibold">Giờ mở cửa:</span>
                      <input 
                        type="time" 
                        required
                        value={formData.openTime || '08:00'}
                        onChange={(e) => setFormData({ ...formData, openTime: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-indigo-400 outline-none font-bold text-slate-900 bg-white"
                      />
                    </div>
                    <div>
                      <span className="text-slate-500 text-[10px] block mb-1 font-semibold">Giờ đóng cửa:</span>
                      <input 
                        type="time" 
                        required
                        value={formData.closeTime || '22:00'}
                        onChange={(e) => setFormData({ ...formData, closeTime: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-indigo-400 outline-none font-bold text-slate-900 bg-white"
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Khung giờ nhận đơn và tiếp nhận Shipper NextPass 2H: <strong className="text-indigo-700">{formData.openTime || '08:00'} - {formData.closeTime || '22:00'}</strong> (Hàng ngày)
                  </p>
                </div>

                {/* 5. Mã số thuế / CCCD */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Mã số thuế doanh nghiệp / CCCD chủ gian hàng *
                  </label>
                  <input 
                    type="text" 
                    required
                    value={formData.taxOrId}
                    onChange={(e) => setFormData({ ...formData, taxOrId: e.target.value })}
                    placeholder="Nhập MST doanh nghiệp (10-13 số) hoặc CCCD cá nhân (12 số)..." 
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-amber-400 outline-none font-medium text-slate-900 bg-slate-50 focus:bg-white transition"
                  />
                </div>

                {/* 6. Địa chỉ lấy hàng */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-rose-600" />
                    <span>Địa chỉ lấy hàng (Kho hàng Shipper NextPass 2H đến lấy) *</span>
                  </label>
                  <input 
                    type="text" 
                    required
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/thành phố..." 
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-amber-400 outline-none font-medium text-slate-900 bg-slate-50 focus:bg-white transition"
                  />
                </div>

                <div className="pt-2">
                  <button 
                    type="submit" 
                    disabled={isSubmitting}
                    className="w-full py-3 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black rounded-xl shadow-md transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-wait"
                  >
                    <span>{isSubmitting ? 'Đang gửi hồ sơ...' : 'Gửi Hồ Sơ Xét Duyệt Mở Shop'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <p className="text-center text-[10px] text-slate-400 mt-2">
                    Bằng việc gửi hồ sơ, bạn đồng ý với Tiêu chuẩn kinh doanh & Quy chế vận hành NextShop
                  </p>
                </div>
              </form>
            </>
          )}
        </div>

      </div>
    </div>
  );
};
