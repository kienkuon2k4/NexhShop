'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  ShieldAlert, 
  Users, 
  Store, 
  DollarSign, 
  CheckCircle2, 
  XCircle, 
  ArrowLeft, 
  BarChart3, 
  AlertCircle,
  ShoppingBag,
  Clock,
  Check,
  X,
  FileText,
  Building2,
  Phone,
  ShieldCheck,
  Lock,
  LogOut,
  Headphones,
  Send,
  MessageSquare,
  Search,
  CheckCheck,
  User,
  Bot,
  Sparkles,
  Percent,
  TrendingUp,
  Receipt,
  CreditCard,
  Download,
  Printer,
  Sliders,
  ArrowUpRight,
  PieChart,
  HelpCircle,
  Edit2,
  Megaphone,
  Flame,
  Zap
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useChat } from '@/context/ChatContext';
import { Product, FlashSaleRequest } from '@/types';
import { formatVND } from '@/utils/format';

interface AdminDashboardProps {
  moderation: React.ReactNode;
  onBackToMarketplace: () => void;
  onOpenLoginModal?: () => void;
  initialTab?: 'pending' | 'active_shops' | 'analytics' | 'live_chat' | 'moderation' | 'flash_sales';
  onTabChange?: (tab: 'pending' | 'active_shops' | 'analytics' | 'live_chat' | 'moderation' | 'flash_sales') => void;
  products?: Product[];
  onUpdateProduct?: (product: Product) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onBackToMarketplace,
  moderation,
  onOpenLoginModal,
  initialTab = 'pending',
  onTabChange,
  products = [],
  onUpdateProduct
}) => {
  const { currentUser, pendingShops, approveShop, rejectShop, buyerOrders } = useAuth();
  const { conversations, sendMessageFromAdmin, markConversationAsReadByAdmin, resetAllConversationsToDefault } = useChat();

  const [activeTab, setActiveTab] = useState(initialTab);
  const [notification, setNotification] = useState<string | null>(null);

  // Đồng bộ tab từ ngoài truyền vào
  useEffect(() => {
    if (initialTab && initialTab !== activeTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Báo cho cha biết khi đổi tab
  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);

  // Chat tab state
  const [selectedConversationId, setSelectedConversationId] = useState<string>(
    conversations[0]?.id || ''
  );
  const [chatFilter, setChatFilter] = useState<'ALL' | 'CUSTOMER' | 'SELLER'>('ALL');
  const [adminReplyText, setAdminReplyText] = useState('');
  const [chatSearch, setChatSearch] = useState('');

  // Điều khiển Tỷ Lệ % Phí Sàn (Platform Commission Rate %)
  const [platformCommissionRate, setPlatformCommissionRate] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('nextshop_platform_commission_rate');
        if (saved) {
          const val = parseFloat(saved);
          if (!isNaN(val) && val >= 0 && val <= 50) return val;
        }
      } catch {}
    }
    return 8.0; // Mặc định 8.0%
  });

  const [inputCommissionRate, setInputCommissionRate] = useState<string>('8.0');
  const [rateSavedNotice, setRateSavedNotice] = useState(false);

  useEffect(() => {
    setInputCommissionRate(platformCommissionRate.toString());
  }, [platformCommissionRate]);

  const handleUpdateCommissionRate = (newRate: number) => {
    const clamped = Math.max(0, Math.min(50, Math.round(newRate * 10) / 10));
    setPlatformCommissionRate(clamped);
    setInputCommissionRate(clamped.toString());
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('nextshop_platform_commission_rate', clamped.toString());
      } catch {}
    }
    setRateSavedNotice(true);
    setTimeout(() => setRateSavedNotice(false), 3000);
  };

  // Quản lý xét duyệt Flash Sale Sàn
  const [flashSaleRequests, setFlashSaleRequests] = useState<FlashSaleRequest[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('nextshop_flash_sale_requests');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {}
    }
    if (products && products.length > 0) {
      return [
        {
          id: `fs-req-${products[0].id}`,
          shopName: products[0].brand || 'Gia Dụng Thông Minh Việt',
          productId: products[0].id,
          productTitle: products[0].title,
          productImage: products[0].image || 'https://images.unsplash.com/photo-1585515320310-259814833e62?auto=format&fit=crop&w=400&q=80',
          slotName: '⚡ Flash Sale Giờ Vàng 12:00 - 14:00 (Hôm nay)',
          originalPrice: products[0].price,
          discountPercent: 20,
          flashPrice: Math.round(products[0].price * 0.8),
          quantityCommitted: 20,
          soldCount: 0,
          status: 'PENDING',
          createdAt: new Date().toLocaleDateString('vi-VN')
        }
      ];
    }
    return [];
  });
  const [fsFilterStatus, setFsFilterStatus] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');

  // Lắng nghe cập nhật flash sale requests từ localStorage
  useEffect(() => {
    const handleSyncFs = () => {
      try {
        const saved = localStorage.getItem('nextshop_flash_sale_requests');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setFlashSaleRequests(parsed);
          }
        }
      } catch {}
    };

    handleSyncFs();
    window.addEventListener('storage', handleSyncFs);
    return () => window.removeEventListener('storage', handleSyncFs);
  }, []);

  const pendingFsCount = flashSaleRequests.filter(r => r.status === 'PENDING').length;
  const approvedFsCount = flashSaleRequests.filter(r => r.status === 'APPROVED').length;
  const rejectedFsCount = flashSaleRequests.filter(r => r.status === 'REJECTED').length;

  const handleApproveFlashSale = (reqId: string) => {
    const target = flashSaleRequests.find(r => r.id === reqId);
    if (!target) return;

    const updated = flashSaleRequests.map(r => r.id === reqId ? { ...r, status: 'APPROVED' as const } : r);
    setFlashSaleRequests(updated);
    try {
      localStorage.setItem('nextshop_flash_sale_requests', JSON.stringify(updated));
    } catch {}

    const matchedProduct = products.find(p => p.id === target.productId);
    if (matchedProduct && onUpdateProduct) {
      onUpdateProduct({
        ...matchedProduct,
        isFlashSale: true,
        flashSalePrice: target.flashPrice,
        flashSaleSlot: target.slotName
      });
    }

    setNotification(`Đã duyệt sản phẩm "${target.productTitle}" của gian hàng "${target.shopName}" tham gia Flash Sale (-${target.discountPercent}%)!`);
  };

  const handleRejectFlashSale = (reqId: string) => {
    const target = flashSaleRequests.find(r => r.id === reqId);
    if (!target) return;

    const updated = flashSaleRequests.map(r => r.id === reqId ? { ...r, status: 'REJECTED' as const } : r);
    setFlashSaleRequests(updated);
    try {
      localStorage.setItem('nextshop_flash_sale_requests', JSON.stringify(updated));
    } catch {}

    const matchedProduct = products.find(p => p.id === target.productId);
    if (matchedProduct && onUpdateProduct && matchedProduct.isFlashSale) {
      onUpdateProduct({
        ...matchedProduct,
        isFlashSale: false,
        flashSalePrice: undefined,
        flashSaleSlot: undefined
      });
    }

    setNotification(`Đã từ chối yêu cầu Flash Sale cho sản phẩm "${target.productTitle}".`);
  };

  // Danh sách các shop đang hoạt động (4 gian hàng chính thức + các shop được Admin phê duyệt)
  const allActiveShops = React.useMemo(() => {
    const baseline = [
      {
        id: 'shop-01',
        name: 'Gia Dụng Thông Minh Việt',
        owner: 'Nguyễn Văn Hùng (seller@nextshop.vn)',
        category: 'Gia Dụng & Bếp',
        phone: '0988 123 456',
        joinDate: '10/11/2026',
        isMall: true,
        sellerId: 'usr-seller-01'
      },
      {
        id: 'shop-02',
        name: 'NextStreet Fashion Official',
        owner: 'Lê Minh Tuấn (fashion@nextshop.vn)',
        category: 'Thời Trang & Sneaker',
        phone: '0933 666 888',
        joinDate: '12/11/2026',
        isMall: true,
        sellerId: 'usr-seller-02'
      },
      {
        id: 'shop-03',
        name: 'TechZone Phụ Kiện & Điện Tử',
        owner: 'Trần Quang Huy (tech@nextshop.vn)',
        category: 'Điện Tử & Thiết Bị Số',
        phone: '0977 111 222',
        joinDate: '15/11/2026',
        isMall: true,
        sellerId: 'usr-seller-03'
      },
      {
        id: 'shop-04',
        name: 'NextTravel Balo & Tiện Ích',
        owner: 'Hoàng Bích Phương (travel@nextshop.vn)',
        category: 'Balo, Túi Xách & Phụ Kiện',
        phone: '0944 555 333',
        joinDate: '18/11/2026',
        isMall: false,
        sellerId: 'usr-seller-04'
      }
    ];

    // Thêm các shop đã được Admin phê duyệt từ danh sách yêu cầu
    const approvedFromRequests = (pendingShops || [])
      .filter(req => req.status === 'APPROVED')
      .map(req => ({
        id: req.id,
        name: req.shopName,
        owner: `${req.userEmail}`,
        category: req.category === 'giadung' ? 'Gia Dụng & Bếp' :
                  req.category === 'thoitrang' ? 'Thời Trang & Sneaker' :
                  req.category === 'dientu' ? 'Điện Tử & Thiết Bị Số' : 'Balo & Tiện Ích',
        phone: req.phone,
        joinDate: req.createdAt || 'Hôm nay',
        isMall: false,
        sellerId: req.id
      }));

    const map = new Map<string, typeof baseline[0]>();
    baseline.forEach(s => map.set(s.name, s));
    approvedFromRequests.forEach(s => {
      if (!map.has(s.name)) {
        map.set(s.name, s);
      }
    });

    return Array.from(map.values());
  }, [pendingShops]);

  // Thống kê tài chính chi tiết từng shop (GMV, Phí sàn, Phí quảng cáo, Thực nhận)
  const shopsFinancialList = React.useMemo(() => {
    return allActiveShops.map(shop => {
      const shopProducts = products.filter(p => 
        p.shopName === shop.name || 
        p.sellerId === shop.sellerId ||
        (!p.shopName && !p.sellerId && p.brand === shop.name)
      );
      const shopProductIds = new Set(shopProducts.map(p => p.id));

      let totalGMV = 0;
      let orderCount = 0;
      let itemsSoldCount = 0;
      let hasDelivered = false;
      let hasPending = false;

      (buyerOrders || []).forEach(bo => {
        const matchingItems = bo.items.filter(it => 
          shopProductIds.has(it.product.id) ||
          (it.product.shopName && it.product.shopName === shop.name) ||
          (it.product.sellerId && it.product.sellerId === shop.sellerId) ||
          (!it.product.shopName && !it.product.sellerId && it.product.brand === shop.name)
        );

        if (matchingItems.length > 0) {
          orderCount += 1;
          const orderShopTotal = matchingItems.reduce((sum, it) => {
            itemsSoldCount += it.quantity;
            return sum + (it.product.price * it.quantity);
          }, 0);
          totalGMV += orderShopTotal;

          if (bo.status === 'DELIVERED') {
            hasDelivered = true;
          } else {
            hasPending = true;
          }
        }
      });

      // Phí sàn thu từ shop theo tỷ lệ %
      const commissionFee = Math.round(totalGMV * (platformCommissionRate / 100));

      // Phí dịch vụ quảng cáo sàn thu từ shop:
      // 1. Phí Đẩy Top (Boost Ads): Đọc từ localStorage nếu có, mặc định 50.000₫ nếu shop có sản phẩm
      let boostFee = 0;
      if (typeof window !== 'undefined') {
        try {
          const savedBoost = localStorage.getItem(`nextshop_seller_boost_${encodeURIComponent(shop.name)}`);
          if (savedBoost) {
            const parsed = JSON.parse(savedBoost);
            if (Array.isArray(parsed)) {
              boostFee = parsed.filter((c: any) => c.status === 'ACTIVE').reduce((sum: number, c: any) => sum + (c.spentAmount || c.budgetDaily || 50000), 0);
            }
          }
        } catch {}
      }
      if (boostFee === 0 && shopProducts.length > 0) {
        boostFee = 50000;
      }

      // 2. Phí Flash Sale Giờ Vàng: 100.000₫/slot
      const flashSaleFee = shopProducts.length > 0 ? 100000 : 0;

      // 3. Phí Gian Hàng NextMall Đối Tác: 200.000₫/tháng
      const mallFee = shop.isMall ? 200000 : 0;

      const advertisingFee = boostFee + flashSaleFee + mallFee;

      // Thực nhận của shop (Net Payout) = GMV - Phí sàn - Phí quảng cáo
      const netPayout = Math.max(0, totalGMV - commissionFee - advertisingFee);

      const settlementStatus = totalGMV === 0 
        ? 'CHUA_CO_DON' 
        : hasPending 
          ? 'CHO_DOI_SOAT' 
          : 'DA_QUYET_TOAN';

      return {
        ...shop,
        skuCount: shopProducts.length,
        orderCount,
        itemsSoldCount,
        gmv: totalGMV,
        commissionRate: platformCommissionRate,
        commissionFee,
        boostFee,
        flashSaleFee,
        mallFee,
        advertisingFee,
        netPayout,
        settlementStatus
      };
    });
  }, [allActiveShops, products, buyerOrders, platformCommissionRate]);

  // Tổng hợp chỉ số tài chính toàn sàn (Platform Totals)
  const platformTotals = React.useMemo(() => {
    const totalGMV = shopsFinancialList.reduce((sum, s) => sum + s.gmv, 0);
    const totalCommission = shopsFinancialList.reduce((sum, s) => sum + s.commissionFee, 0);
    const totalAdvertising = shopsFinancialList.reduce((sum, s) => sum + s.advertisingFee, 0);
    const totalPlatformNetRevenue = totalCommission + totalAdvertising;
    const totalSellerPayout = shopsFinancialList.reduce((sum, s) => sum + s.netPayout, 0);
    const totalOrders = shopsFinancialList.reduce((sum, s) => sum + s.orderCount, 0);
    const totalItemsSold = shopsFinancialList.reduce((sum, s) => sum + s.itemsSoldCount, 0);
    const takeRate = totalGMV > 0 ? ((totalPlatformNetRevenue / totalGMV) * 100).toFixed(1) : '0.0';

    return {
      totalGMV,
      totalCommission,
      totalAdvertising,
      totalPlatformNetRevenue,
      totalSellerPayout,
      totalOrders,
      totalItemsSold,
      takeRate
    };
  }, [shopsFinancialList]);

  // Xuất file CSV Báo Cáo Tài Chính Đối Soát Sàn
  const handleExportFinancialCSV = () => {
    const headers = [
      'STT',
      'Tên Gian Hàng',
      'Chủ Sở Hữu',
      'Ngành Hàng',
      'Số Đơn Hàng',
      'Số SP Đã Bán',
      'Doanh Thu GMV (VNĐ)',
      'Tỷ Lệ Phí Sàn (%)',
      'Tiền Phí Sàn Thu (VNĐ)',
      'Phí Đẩy Top (VNĐ)',
      'Phí Flash Sale (VNĐ)',
      'Phí NextMall (VNĐ)',
      'Tổng Phí Quảng Cáo (VNĐ)',
      'Thực Nhận Của Shop (VNĐ)',
      'Trạng Thái Đối Soát'
    ];

    const rows = shopsFinancialList.map((s, idx) => [
      idx + 1,
      `"${s.name.replace(/"/g, '""')}"`,
      `"${s.owner.replace(/"/g, '""')}"`,
      `"${s.category.replace(/"/g, '""')}"`,
      s.orderCount,
      s.itemsSoldCount,
      s.gmv,
      `${s.commissionRate}%`,
      s.commissionFee,
      s.boostFee,
      s.flashSaleFee,
      s.mallFee,
      s.advertisingFee,
      s.netPayout,
      s.settlementStatus === 'DA_QUYET_TOAN' ? 'Đã quyết toán' :
      s.settlementStatus === 'CHO_DOI_SOAT' ? 'Chờ đối soát' : 'Chưa phát sinh đơn'
    ]);

    rows.push([
      'TỔNG',
      '"TOÀN SÀN NEXTSHOP"',
      '"---"',
      '"---"',
      platformTotals.totalOrders,
      platformTotals.totalItemsSold,
      platformTotals.totalGMV,
      `${platformCommissionRate}%`,
      platformTotals.totalCommission,
      shopsFinancialList.reduce((sum, s) => sum + s.boostFee, 0),
      shopsFinancialList.reduce((sum, s) => sum + s.flashSaleFee, 0),
      shopsFinancialList.reduce((sum, s) => sum + s.mallFee, 0),
      platformTotals.totalAdvertising,
      platformTotals.totalSellerPayout,
      `Take-Rate: ${platformTotals.takeRate}%`
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const now = new Date();
    const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    link.href = url;
    link.setAttribute('download', `BaoCao_TaiChinh_NextShop_${dateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleApprove = (reqId: string, shopName: string) => {
    approveShop(reqId);
    setNotification(`Đã PHÊ DUYỆT thành công gian hàng "${shopName}"! Quyền tài khoản đã được cấp thành SELLER.`);
    setTimeout(() => setNotification(null), 5000);
  };

  const handleReject = (reqId: string, shopName: string) => {
    rejectShop(reqId);
    setNotification(`Đã TỪ CHỐI hồ sơ gian hàng "${shopName}".`);
    setTimeout(() => setNotification(null), 5000);
  };

  const pendingCount = pendingShops.filter(s => s.status === 'PENDING').length;
  const totalUnreadChat = conversations.reduce((acc, c) => acc + (c.unreadCountForAdmin || 0), 0);

  // Filter conversations
  const filteredConversations = conversations.filter(c => {
    if (chatFilter === 'CUSTOMER' && c.userRole === 'SELLER') return false;
    if (chatFilter === 'SELLER' && c.userRole !== 'SELLER') return false;
    if (chatSearch.trim()) {
      const q = chatSearch.toLowerCase();
      const matchName = c.userName?.toLowerCase().includes(q);
      const matchEmail = c.userEmail?.toLowerCase().includes(q);
      const matchShop = c.shopName?.toLowerCase().includes(q);
      return matchName || matchEmail || matchShop;
    }
    return true;
  });

  // Tự động chọn cuộc hội thoại hợp lệ nếu chưa chọn hoặc id bị mất
  useEffect(() => {
    if (!selectedConversationId && conversations.length > 0) {
      setSelectedConversationId(conversations[0].id);
    } else if (selectedConversationId && !conversations.some(c => c.id === selectedConversationId) && conversations.length > 0) {
      setSelectedConversationId(conversations[0].id);
    }
  }, [conversations, selectedConversationId]);

  const activeSelectedConv = conversations.find(c => c.id === selectedConversationId) || conversations[0];
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Tự động cuộn xuống cuối khi có tin nhắn mới
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSelectedConv?.messages?.length]);

  // Đánh dấu đã đọc khi đang xem hội thoại
  useEffect(() => {
    if (activeSelectedConv && activeSelectedConv.unreadCountForAdmin > 0) {
      markConversationAsReadByAdmin(activeSelectedConv.id);
    }
  }, [activeSelectedConv?.id, activeSelectedConv?.messages?.length, activeSelectedConv?.unreadCountForAdmin]);

  const handleSelectConversation = (convId: string) => {
    setSelectedConversationId(convId);
    markConversationAsReadByAdmin(convId);
  };

  const handleAdminSend = (textToSend?: string) => {
    const text = textToSend || adminReplyText;
    if (!text.trim() || !activeSelectedConv) return;

    sendMessageFromAdmin(activeSelectedConv.id, text.trim());
    if (!textToSend) setAdminReplyText('');
  };

  const cannedResponses = [
    'Dạ chào bạn, tôi là Quản Trị Viên sàn NextShop, xin hỏi bạn cần hỗ trợ gì ạ?',
    'Hồ sơ đăng ký gian hàng của bạn đã được tiếp nhận và đang được duyệt ngay trong hôm nay nhé!',
    'Đơn hàng của bạn đang được bàn giao cho đơn vị vận chuyển NextPass hỏa tốc 2 giờ.',
    'Shop của bạn đủ điều kiện tham gia Flash Sale sắp tới. Mời bạn vào Kênh Người Bán để cấu hình giá ưu đãi nhé!'
  ];

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col text-slate-900 text-xs">
      
      {/* Top Admin Header Bar */}
      <header className="bg-slate-950 text-white px-5 py-3 flex items-center justify-between border-b border-slate-800 shadow-md sticky top-0 z-30">
        <div className="flex items-center gap-4">
          <button 
            onClick={onBackToMarketplace}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Về trang chủ sàn</span>
          </button>

          <div className="h-5 w-px bg-slate-800 hidden sm:block"></div>

          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-rose-600 flex items-center justify-center text-white font-black shadow-sm">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <span className="font-extrabold text-sm text-white">NextShop Admin Console</span>
              <span className="text-[10px] ml-2 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold border border-rose-500/30">
                Super Admin: {currentUser?.name}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span className="text-slate-400 text-xs hidden md:inline">Hệ thống Online</span>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {notification && (
        <div className="max-w-[1400px] w-full mx-auto px-4 pt-4">
          <div className="p-3.5 bg-emerald-600 text-white rounded-xl shadow-lg flex items-center justify-between font-bold animate-in fade-in slide-in-from-top-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>{notification}</span>
            </div>
            <button onClick={() => setNotification(null)} className="text-white/80 hover:text-white text-xs cursor-pointer">
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Main Admin Content */}
      <div className="max-w-[1400px] w-full mx-auto px-4 py-6 flex-1 space-y-6">
        
        {/* Platform Overview Financial KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-slate-500 font-medium">Tổng GMV toàn sàn</span>
              <div className="text-2xl font-black text-slate-900 mt-1">
                {formatVND(platformTotals.totalGMV)}
              </div>
              <span className="text-slate-400 text-[11px] font-medium mt-1 block">
                {platformTotals.totalOrders > 0 
                  ? `${platformTotals.totalOrders} đơn hàng (${platformTotals.totalItemsSold} sản phẩm)` 
                  : 'Chưa phát sinh doanh thu'}
              </span>
            </div>
            <div className="w-12 h-12 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-700">
              <DollarSign className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-slate-500 font-medium">Doanh thu sàn thu về</span>
              <div className="text-2xl font-black text-indigo-700 mt-1">
                {formatVND(platformTotals.totalPlatformNetRevenue)}
              </div>
              <span className="text-slate-400 text-[11px] mt-1 block">
                Phí sàn + QC (Take-Rate: <strong className="text-indigo-600">{platformTotals.takeRate}%</strong>)
              </span>
            </div>
            <div className="w-12 h-12 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-700">
              <TrendingUp className="w-6 h-6" />
            </div>
          </div>

          <div 
            onClick={() => setActiveTab('analytics')}
            className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between cursor-pointer hover:border-cyan-400 transition"
            title="Bấm để chuyển tới bảng điều chỉnh % phí sàn"
          >
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-medium">% Phí sàn áp dụng</span>
                <span className="text-[10px] text-cyan-600 font-bold bg-cyan-50 px-1.5 py-0.2 rounded border border-cyan-200">
                  Tùy chỉnh
                </span>
              </div>
              <div className="text-2xl font-black text-cyan-700 mt-1">
                {platformCommissionRate.toFixed(1)}%
              </div>
              <span className="text-slate-400 text-[11px] mt-1 block">
                Thu {formatVND(platformTotals.totalCommission)} tiền hoa hồng
              </span>
            </div>
            <div className="w-12 h-12 rounded-xl bg-cyan-100 flex items-center justify-center text-cyan-700">
              <Percent className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-slate-500 font-medium">Doanh thu phí quảng cáo</span>
              <div className="text-2xl font-black text-amber-600 mt-1">
                {formatVND(platformTotals.totalAdvertising)}
              </div>
              <span className="text-slate-400 text-[11px] mt-1 block">
                Đẩy Top + Flash Sale + NextMall
              </span>
            </div>
            <div className="w-12 h-12 rounded-xl bg-amber-100 flex items-center justify-center text-amber-700">
              <Receipt className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* Navigation Tabs trong Admin */}
        <div className="flex flex-wrap border-b border-slate-200 bg-white rounded-t-2xl px-6 pt-4 gap-4 shadow-xs">
          <button
            onClick={() => setActiveTab('pending')}
            className={`pb-3 font-bold text-xs flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === 'pending'
                ? 'border-rose-600 text-rose-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>Hồ Sơ Chờ Phê Duyệt</span>
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                {pendingCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('moderation')}
            className={`pb-3 font-bold text-xs flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === 'moderation' ? 'border-rose-600 text-rose-600' : 'border-transparent text-slate-500'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Kiểm duyệt nội dung</span>
          </button>
          <button
            onClick={() => setActiveTab('live_chat')}
            className={`pb-3 font-bold text-xs flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === 'live_chat'
                ? 'border-rose-600 text-rose-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Headphones className="w-4 h-4" />
            <span>Trung Tâm Hỗ Trợ CSKH Trực Tuyến</span>
            {totalUnreadChat > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold animate-pulse">
                {totalUnreadChat}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('active_shops')}
            className={`pb-3 font-bold text-xs flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === 'active_shops'
                ? 'border-rose-600 text-rose-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>Danh Sách Gian Hàng Đang Hoạt Động</span>
          </button>

          <button
            onClick={() => setActiveTab('analytics')}
            className={`pb-3 font-bold text-xs flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === 'analytics'
                ? 'border-rose-600 text-rose-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Thống Kê Doanh Thu & Sàn</span>
          </button>

          <button
            onClick={() => setActiveTab('flash_sales')}
            className={`pb-3 font-bold text-xs flex items-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === 'flash_sales'
                ? 'border-rose-600 text-rose-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Flame className="w-4 h-4 text-rose-600" />
            <span>⚡ Duyệt Flash Sale</span>
            {pendingFsCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold animate-pulse">
                {pendingFsCount}
              </span>
            )}
          </button>
        </div>

        {/* TAB 1: DANH SÁCH HỒ SƠ ĐĂNG KÝ MỞ SHOP CỦA NGƯỜI MUA */}
        {activeTab === 'pending' && (
          <div className="bg-white p-6 rounded-b-2xl border-x border-b border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base text-slate-900">Kiểm Duyệt & Phê Duyệt Hồ Sơ Người Bán Mới</h2>
                <p className="text-slate-500 text-[11px]">
                  Người mua nộp đơn mở shop phải được Quản trị viên thẩm định MST/CCCD trước khi cấp quyền Bán hàng.
                </p>
              </div>
              <span className="text-xs font-bold text-slate-500">
                Tổng hồ sơ tiếp nhận: {pendingShops.length}
              </span>
            </div>

            {pendingShops.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200 text-slate-500">
                Chưa có hồ sơ đăng ký mở gian hàng nào đang chờ duyệt.
              </div>
            ) : (
              <div className="space-y-3">
                {pendingShops.map((req) => (
                  <div 
                    key={req.id} 
                    className={`p-4 rounded-xl border transition ${
                      req.status === 'PENDING'
                        ? 'bg-amber-50/40 border-amber-300 ring-1 ring-amber-300/50'
                        : req.status === 'APPROVED'
                        ? 'bg-emerald-50/30 border-emerald-200'
                        : 'bg-rose-50/30 border-rose-200'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      
                      {/* Cột thông tin hồ sơ */}
                      <div className="space-y-2 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-sm text-slate-900">{req.shopName}</span>
                          <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                            req.status === 'PENDING' ? 'bg-amber-100 text-amber-800' :
                            req.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' :
                            'bg-rose-100 text-rose-800'
                          }`}>
                            {req.status === 'PENDING' && '⏳ Chờ Admin Duyệt'}
                            {req.status === 'APPROVED' && '✓ Đã Phê Duyệt - Cấp Quyền SELLER'}
                            {req.status === 'REJECTED' && '✕ Đã Từ Chối'}
                          </span>
                          <span className="text-[10px] text-slate-400">Mã đơn: {req.id} • {req.createdAt}</span>
                        </div>

                        {req.description && (
                          <div className="text-[11px] text-slate-700 bg-amber-50/50 p-2 rounded-lg border border-amber-200/60 leading-relaxed">
                            <span className="text-amber-900 font-bold">Mô tả shop:</span> {req.description}
                          </div>
                        )}

                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px] text-slate-600">
                          <div>
                            <span className="text-slate-400 block text-[10px]">Tài khoản nộp đơn:</span>
                            <strong className="text-slate-800">{req.userEmail}</strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Ngành hàng:</span>
                            <strong className="text-slate-800">
                              {req.category === 'giadung' ? 'Gia Dụng & Đời Sống' :
                               req.category === 'thoitrang' ? 'Thời Trang & Sneaker' :
                               req.category === 'dientu' ? 'Điện Tử & Thiết Bị Số' :
                               req.category === 'phukien' ? 'Balo & Phụ Kiện' :
                               req.category === 'mypham' ? 'Mỹ Phẩm & Sắc Đẹp' :
                               req.category === 'mebe' ? 'Mẹ & Bé' :
                               req.category === 'bachhoa' ? 'Bách Hóa Tiêu Dùng' : req.category}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Giờ hoạt động:</span>
                            <strong className="text-slate-800 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-indigo-600" />
                              <span>{req.openTime || '08:00'} - {req.closeTime || '22:00'}</span>
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Số điện thoại:</span>
                            <strong className="text-slate-800">{req.phone}</strong>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] text-slate-600">
                          <div className="bg-white/70 p-2 rounded-lg border border-slate-200/60">
                            <span className="text-slate-400 font-medium">MST / CCCD:</span> <strong className="text-slate-800">{req.taxOrId}</strong>
                          </div>
                          <div className="bg-white/70 p-2 rounded-lg border border-slate-200/60">
                            <span className="text-slate-400 font-medium">Kho lấy hàng:</span> <strong className="text-slate-800">{req.address}</strong>
                          </div>
                        </div>
                      </div>

                      {/* Cột thao tác duyệt của Admin */}
                      <div className="flex items-center gap-2 shrink-0">
                        {req.status === 'PENDING' ? (
                          <>
                            <button
                              onClick={() => handleApprove(req.id, req.shopName)}
                              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-sm transition cursor-pointer flex items-center gap-1.5"
                            >
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                              <span>Phê Duyệt Gian Hàng</span>
                            </button>

                            <button
                              onClick={() => handleReject(req.id, req.shopName)}
                              className="px-3 py-2 rounded-xl bg-slate-200 hover:bg-rose-100 text-slate-700 hover:text-rose-700 font-bold text-xs transition cursor-pointer flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Từ Chối</span>
                            </button>
                          </>
                        ) : (
                          <div className="text-xs font-bold text-slate-500 px-3 py-1 bg-slate-100 rounded-lg">
                            {req.status === 'APPROVED' ? 'Đã kích hoạt gian hàng' : 'Đã hủy hồ sơ'}
                          </div>
                        )}
                      </div>

                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: TRUNG TÂM HỖ TRỢ CSKH TRỰC TUYẾN (LIVE CHAT QUẢN TRỊ VIÊN) */}
        {activeTab === 'moderation' && <div className="p-4">{moderation}</div>}
        {activeTab === 'live_chat' && (
          <div className="bg-white rounded-b-2xl border-x border-b border-slate-200 shadow-xs flex flex-col md:flex-row min-h-[640px] overflow-hidden">
            
            {/* Left Column: Conversations List */}
            <div className="w-full md:w-80 lg:w-96 border-r border-slate-200 flex flex-col bg-slate-50/50">
              
              {/* Header & Filter Controls */}
              <div className="p-4 border-b border-slate-200 space-y-3 bg-white">
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                    <Headphones className="w-4 h-4 text-rose-600" />
                    <span>Hộp Thư Hỗ Trợ Trực Tiếp</span>
                  </h3>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></span>
                    Trực tuyến
                  </span>
                </div>

                {/* Search Bar */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Tìm tên, email hoặc tên shop..."
                    value={chatSearch}
                    onChange={(e) => setChatSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:border-rose-400 outline-none transition"
                  />
                </div>

                {/* Filter Pills */}
                <div className="flex gap-1">
                  <button
                    onClick={() => setChatFilter('ALL')}
                    className={`flex-1 py-1 rounded-lg font-bold text-[10px] transition cursor-pointer ${
                      chatFilter === 'ALL'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    Tất cả ({conversations.length})
                  </button>
                  <button
                    onClick={() => setChatFilter('CUSTOMER')}
                    className={`flex-1 py-1 rounded-lg font-bold text-[10px] transition cursor-pointer ${
                      chatFilter === 'CUSTOMER'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    Người mua ({conversations.filter(c => c.userRole !== 'SELLER').length})
                  </button>
                  <button
                    onClick={() => setChatFilter('SELLER')}
                    className={`flex-1 py-1 rounded-lg font-bold text-[10px] transition cursor-pointer ${
                      chatFilter === 'SELLER'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    Chủ shop ({conversations.filter(c => c.userRole === 'SELLER').length})
                  </button>
                </div>
              </div>

              {/* Conversations Scroll List */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {filteredConversations.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 text-xs">
                    Không tìm thấy hội thoại nào phù hợp.
                  </div>
                ) : (
                  filteredConversations.map((conv) => {
                    const isSelected = conv.id === (activeSelectedConv?.id);
                    const lastMsg = conv.messages[conv.messages.length - 1];
                    const isSeller = conv.userRole === 'SELLER';

                    return (
                      <div
                        key={conv.id}
                        onClick={() => handleSelectConversation(conv.id)}
                        className={`p-3.5 transition cursor-pointer flex items-start gap-3 ${
                          isSelected
                            ? 'bg-white border-l-4 border-rose-600 shadow-sm'
                            : 'hover:bg-white/80'
                        }`}
                      >
                        {/* Avatar */}
                        <div className="relative shrink-0">
                          <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-black text-white shadow-xs ${
                            isSeller 
                              ? 'bg-gradient-to-tr from-amber-500 to-orange-600' 
                              : 'bg-gradient-to-tr from-blue-500 to-indigo-600'
                          }`}>
                            {isSeller ? <Store className="w-5 h-5" /> : <User className="w-5 h-5" />}
                          </div>
                          {conv.unreadCountForAdmin > 0 && (
                            <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-600 text-white font-black text-[10px] flex items-center justify-center border-2 border-white">
                              {conv.unreadCountForAdmin}
                            </span>
                          )}
                        </div>

                        {/* Conv Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-0.5">
                            <h4 className="font-extrabold text-xs text-slate-900 truncate">
                              {conv.userName}
                            </h4>
                            <span className="text-[10px] text-slate-400 shrink-0 ml-1">
                              {conv.lastUpdated}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 mb-1">
                            <span className={`px-1.5 py-0.2 rounded font-bold text-[9px] ${
                              isSeller 
                                ? 'bg-amber-100 text-amber-800' 
                                : 'bg-blue-100 text-blue-800'
                            }`}>
                              {isSeller ? 'Chủ Gian Hàng' : 'Người Mua'}
                            </span>
                            {conv.shopName && (
                              <span className="text-[10px] text-slate-500 truncate max-w-[120px]">
                                • {conv.shopName}
                              </span>
                            )}
                          </div>

                          <p className="text-[11px] text-slate-500 truncate">
                            {lastMsg ? lastMsg.text : 'Chưa có tin nhắn...'}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

            </div>

            {/* Right Column: Chat Window With Selected User */}
            <div className="flex-1 flex flex-col bg-white">
              {activeSelectedConv ? (
                <>
                  {/* Chat Top Header */}
                  <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-black text-white shadow-sm ${
                        activeSelectedConv.userRole === 'SELLER'
                          ? 'bg-gradient-to-tr from-amber-500 to-orange-600'
                          : 'bg-gradient-to-tr from-blue-500 to-indigo-600'
                      }`}>
                        {activeSelectedConv.userRole === 'SELLER' ? <Store className="w-5 h-5" /> : <User className="w-5 h-5" />}
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-extrabold text-sm text-slate-900">
                            {activeSelectedConv.userName}
                          </h3>
                          <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                            activeSelectedConv.userRole === 'SELLER'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}>
                            {activeSelectedConv.userRole === 'SELLER' ? '🏪 Đối Tác Bán Hàng (Seller)' : '👤 Khách Mua Hàng (Customer)'}
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span>{activeSelectedConv.userEmail}</span>
                          {activeSelectedConv.shopName && (
                            <span>• Shop: <strong>{activeSelectedConv.shopName}</strong></span>
                          )}
                          <span className="text-emerald-600 font-bold flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            Đang kết nối phiên hỗ trợ
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                        Admin ID: {currentUser?.id || 'admin-01'}
                      </span>
                    </div>
                  </div>

                  {/* Messages Flow */}
                  <div className="flex-1 p-5 overflow-y-auto space-y-4 bg-slate-50/40">
                    {activeSelectedConv.messages.map((m) => {
                      const isMeAdmin = m.sender === 'agent';
                      const isBot = m.sender === 'bot';
                      const isUser = m.sender === 'user';

                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isMeAdmin ? 'items-end' : 'items-start'}`}
                        >
                          {/* Sender Label */}
                          <div className="text-[10px] text-slate-400 mb-1 flex items-center gap-1 px-1">
                            {isMeAdmin ? (
                              <span className="font-bold text-rose-700 flex items-center gap-1">
                                <ShieldAlert className="w-3 h-3" />
                                {m.senderName} (Bạn)
                              </span>
                            ) : isBot ? (
                              <span className="font-bold text-amber-700 flex items-center gap-1">
                                <Bot className="w-3 h-3" />
                                {m.senderName}
                              </span>
                            ) : (
                              <span className="font-bold text-slate-700 flex items-center gap-1">
                                <User className="w-3 h-3" />
                                {m.senderName}
                              </span>
                            )}
                          </div>

                          {/* Message Bubble */}
                          <div
                            className={`max-w-[75%] p-3.5 rounded-2xl text-xs leading-relaxed whitespace-pre-line shadow-xs ${
                              isMeAdmin
                                ? 'bg-gradient-to-r from-rose-600 to-rose-700 text-white rounded-br-xs shadow-md'
                                : isBot
                                ? 'bg-amber-50/80 border border-amber-200 text-amber-950 rounded-bl-xs'
                                : 'bg-white border border-slate-200 text-slate-900 rounded-bl-xs'
                            }`}
                          >
                            {m.text}
                          </div>

                          {/* Timestamp */}
                          <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-1 px-1">
                            <span>{m.time}</span>
                            {isMeAdmin && <CheckCheck className="w-3 h-3 text-emerald-500" />}
                          </div>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Fast Canned Responses Chips */}
                  <div className="px-4 py-2 bg-slate-50 border-t border-slate-200">
                    <div className="text-[10px] font-bold text-slate-400 mb-1.5 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-amber-500" />
                      <span>Câu trả lời mẫu nhanh của Quản Trị Viên:</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {cannedResponses.map((res, i) => (
                        <button
                          key={i}
                          onClick={() => handleAdminSend(res)}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-slate-700 hover:text-rose-700 text-[10px] font-medium transition cursor-pointer text-left truncate max-w-[320px]"
                          title={res}
                        >
                          {res}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Admin Reply Box */}
                  <form
                    onSubmit={(e) => { e.preventDefault(); handleAdminSend(); }}
                    className="p-4 bg-white border-t border-slate-200 flex items-center gap-3"
                  >
                    <input
                      type="text"
                      placeholder={`Phản hồi trực tiếp cho ${activeSelectedConv.userName}...`}
                      value={adminReplyText}
                      onChange={(e) => setAdminReplyText(e.target.value)}
                      className="flex-1 px-4 py-3 rounded-xl border border-slate-200 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none text-xs text-slate-900 bg-slate-50 focus:bg-white transition"
                    />

                    <button
                      type="submit"
                      disabled={!adminReplyText.trim()}
                      className="px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs shadow-md transition cursor-pointer flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                    >
                      <Send className="w-4 h-4 stroke-[2.5]" />
                      <span>Gửi Phản Hồi</span>
                    </button>
                  </form>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
                  <Headphones className="w-12 h-12 text-slate-300 mb-3" />
                  <p className="text-sm font-bold text-slate-600">Chọn một hội thoại bên trái để bắt đầu chat trực tiếp</p>
                  <p className="text-xs text-slate-400 mt-1">Bạn có thể phản hồi tin nhắn từ cả Người mua và Chủ shop.</p>
                </div>
              )}
            </div>

          </div>
        )}

        {/* TAB 3: GIAN HÀNG ĐANG HOẠT ĐỘNG TRÊN SÀN */}
        {activeTab === 'active_shops' && (
          <div className="bg-white p-6 rounded-b-2xl border-x border-b border-slate-200 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
                  <Store className="w-5 h-5 text-indigo-600" />
                  <span>Danh Sách Gian Hàng Đang Kinh Doanh ({shopsFinancialList.length} Shop)</span>
                </h2>
                <p className="text-slate-500 text-[11px] mt-0.5">
                  Quản lý tình trạng hoạt động, số lượng SKU và kết quả kinh doanh độc lập của từng gian hàng
                </p>
              </div>

              <button
                onClick={() => setActiveTab('analytics')}
                className="px-3.5 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-bold text-xs flex items-center gap-1.5 border border-indigo-200 transition cursor-pointer self-start sm:self-auto shadow-2xs"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Xem Đối Soát Tài Chính Sàn</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 font-bold text-[11px] bg-slate-50/70">
                    <th className="py-3 px-3">TÊN GIAN HÀNG</th>
                    <th className="py-3 px-3">CHỦ SHOP / LIÊN HỆ</th>
                    <th className="py-3 px-3">NGÀNH HÀNG</th>
                    <th className="py-3 px-3 text-center">SKU ĐANG BÁN</th>
                    <th className="py-3 px-3 text-right">DOANH THU GMV</th>
                    <th className="py-3 px-3 text-right">PHÍ SÀN ({platformCommissionRate}%)</th>
                    <th className="py-3 px-3 text-right">THỰC NHẬN</th>
                    <th className="py-3 px-3 text-center">TRẠNG THÁI</th>
                    <th className="py-3 px-3 text-right">THAO TÁC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {shopsFinancialList.map(s => (
                    <tr key={s.id} className="hover:bg-slate-50 transition">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                            <Store className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              <span>{s.name}</span>
                              {s.isMall && (
                                <span className="px-1.5 py-0.2 bg-rose-600 text-white font-black text-[9px] rounded">
                                  NextMall
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400">Gia nhập: {s.joinDate}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-800 font-semibold">{s.owner}</div>
                        <div className="text-[10px] text-slate-400">{s.phone}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-medium">
                          {s.category}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="font-bold text-slate-900">{s.skuCount} SKU</span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <strong className="text-slate-900 font-bold">{formatVND(s.gmv)}</strong>
                        <div className="text-[10px] text-slate-400">{s.orderCount} đơn hàng</div>
                      </td>
                      <td className="py-3 px-3 text-right text-rose-600 font-bold">
                        {formatVND(s.commissionFee)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <strong className="text-emerald-700 font-black">{formatVND(s.netPayout)}</strong>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                          Hoạt Động
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button 
                          onClick={() => setActiveTab('analytics')}
                          className="px-3 py-1 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-[11px] transition cursor-pointer shadow-2xs"
                        >
                          Đối Soát
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: THỐNG KÊ TÀI CHÍNH & DOANH THU SÀN */}
        {activeTab === 'analytics' && (
          <div className="bg-white p-6 rounded-b-2xl border-x border-b border-slate-200 shadow-xs space-y-6">
            
            {/* Header & Export Tools */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-5">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-extrabold text-lg text-slate-900 flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-rose-600" />
                    <span>Báo Cáo Tài Chính & Doanh Thu Sàn NextShop</span>
                  </h2>
                  <span className="bg-rose-100 text-rose-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                    Thời Gian Thực
                  </span>
                </div>
                <p className="text-slate-500 text-xs mt-1">
                  Tổng hợp doanh thu sàn, doanh thu từng shop, đối soát phí sàn hoa hồng và các nguồn thu phí quảng cáo
                </p>
              </div>

              {/* Action Buttons: Export CSV & Print */}
              <div className="flex items-center gap-2.5">
                <button
                  onClick={handleExportFinancialCSV}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  title="Tải về file Excel CSV thống kê đầy đủ để lưu trữ hoặc đối soát ngân hàng"
                >
                  <Download className="w-4 h-4" />
                  <span>Xuất File CSV (Excel)</span>
                </button>

                <button
                  onClick={() => window.print()}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 border border-slate-300 transition cursor-pointer"
                  title="In phiếu quyết toán tài chính sàn"
                >
                  <Printer className="w-4 h-4 text-slate-500" />
                  <span>In Quyết Toán</span>
                </button>
              </div>
            </div>

            {/* BẢNG ĐIỀU KHIỂN: CẤU HÌNH % PHÍ SÀN (PLATFORM COMMISSION CONTROLLER) */}
            <div className="p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white shadow-md space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-cyan-400" />
                    <h3 className="font-extrabold text-sm text-white">
                      Cấu Hình Tỷ Lệ % Phí Sàn (Platform Commission Fee)
                    </h3>
                    <span className="bg-cyan-500/20 text-cyan-300 font-bold text-[10px] px-2 py-0.5 rounded-full border border-cyan-400/30">
                      Hiện tại: {platformCommissionRate.toFixed(1)}%
                    </span>
                  </div>
                  <p className="text-slate-300 text-[11px] mt-1">
                    Điều chỉnh tỷ lệ chiết khấu hoa hồng áp dụng trên mọi đơn hàng phát sinh. Số liệu doanh thu và đối soát sẽ tự động tính toán lại tức thì.
                  </p>
                </div>

                {/* Quick Presets & Custom Input */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl border border-white/15">
                    {[3, 5, 8, 10, 12].map(rate => (
                      <button
                        key={rate}
                        onClick={() => handleUpdateCommissionRate(rate)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          platformCommissionRate === rate
                            ? 'bg-cyan-400 text-slate-950 shadow-sm'
                            : 'text-white/80 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {rate}%
                      </button>
                    ))}
                  </div>

                  {/* Input tùy chỉnh */}
                  <div className="flex items-center gap-1">
                    <div className="relative">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="50"
                        value={inputCommissionRate}
                        onChange={(e) => setInputCommissionRate(e.target.value)}
                        className="w-20 px-2.5 py-1.5 rounded-xl bg-white text-slate-900 font-bold text-xs text-center outline-none border border-cyan-400 focus:ring-2 focus:ring-cyan-400/30"
                      />
                      <span className="absolute right-2 top-2 text-slate-400 text-[10px] font-bold">%</span>
                    </div>

                    <button
                      onClick={() => {
                        const val = parseFloat(inputCommissionRate);
                        if (!isNaN(val)) handleUpdateCommissionRate(val);
                      }}
                      className="px-3 py-1.5 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black rounded-xl text-xs transition cursor-pointer shadow-sm"
                    >
                      Áp Dụng
                    </button>
                  </div>
                </div>
              </div>

              {rateSavedNotice && (
                <div className="text-emerald-400 text-[11px] font-bold flex items-center gap-1.5 animate-in fade-in">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Đã cập nhật tỷ lệ phí sàn thành {platformCommissionRate.toFixed(1)}%! Toàn bộ bảng kê tài chính đã được tính toán lại theo tỷ lệ mới.</span>
                </div>
              )}
            </div>

            {/* 4 THẺ TỔNG HỢP DÒNG TIỀN SÀN (CASHFLOW METRIC CARDS) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              
              {/* 1. Tổng GMV */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 text-[11px] font-bold uppercase tracking-wider">
                    Tổng GMV Toàn Sàn
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <DollarSign className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900">
                  {formatVND(platformTotals.totalGMV)}
                </div>
                <div className="text-[11px] text-slate-500">
                  Tổng giá trị giao dịch phát sinh từ <strong className="text-slate-700">{platformTotals.totalOrders} đơn hàng</strong>
                </div>
              </div>

              {/* 2. Tiền Phí Sàn Thu Được */}
              <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-indigo-900 text-[11px] font-bold uppercase tracking-wider">
                    Tiền Phí Sàn Đã Thu ({platformCommissionRate}%)
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                    <Percent className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-indigo-700">
                  {formatVND(platformTotals.totalCommission)}
                </div>
                <div className="text-[11px] text-indigo-900/70">
                  Hoa hồng trực tiếp trích từ doanh thu các gian hàng
                </div>
              </div>

              {/* 3. Doanh Thu Dịch Vụ Quảng Cáo */}
              <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-amber-900 text-[11px] font-bold uppercase tracking-wider">
                    Phí Dịch Vụ Quảng Cáo
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-amber-600">
                  {formatVND(platformTotals.totalAdvertising)}
                </div>
                <div className="text-[11px] text-amber-900/70">
                  Gồm Đẩy Top tìm kiếm, Flash Sale và Huy hiệu NextMall
                </div>
              </div>

              {/* 4. Tổng Tiền Quyết Toán Cho Shop */}
              <div className="p-4 rounded-2xl border border-cyan-200 bg-cyan-50/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-cyan-900 text-[11px] font-bold uppercase tracking-wider">
                    Thực Trả Cho Người Bán
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-cyan-100 text-cyan-700 flex items-center justify-center">
                    <CreditCard className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-black text-cyan-800">
                  {formatVND(platformTotals.totalSellerPayout)}
                </div>
                <div className="text-[11px] text-cyan-900/70">
                  Số tiền đối soát thực tế chuyển vào tài khoản các Shop
                </div>
              </div>

            </div>

            {/* BẢNG KÊ KHAI CHI TIẾT TÀI CHÍNH TỪNG SHOP (SHOP-BY-SHOP SETTLEMENT TABLE) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-rose-600" />
                    <span>Bảng Kê Đối Soát Tài Chính Từng Shop (Chi Tiết Doanh Thu & Khấu Trừ)</span>
                  </h3>
                  <p className="text-slate-500 text-[11px]">
                    Công thức: Thực nhận = Doanh thu GMV - Phí sàn ({platformCommissionRate}%) - Phí dịch vụ quảng cáo
                  </p>
                </div>
                <span className="text-xs font-bold text-slate-500">
                  {shopsFinancialList.length} Gian Hàng
                </span>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-2xl shadow-xs">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-600 font-bold text-[11px] border-b border-slate-200">
                      <th className="py-3 px-3">GIAN HÀNG</th>
                      <th className="py-3 px-3 text-center">SỐ ĐƠN</th>
                      <th className="py-3 px-3 text-center">SP BÁN</th>
                      <th className="py-3 px-3 text-right">DOANH THU GMV</th>
                      <th className="py-3 px-3 text-center">% PHÍ SÀN</th>
                      <th className="py-3 px-3 text-right">TIỀN PHÍ SÀN</th>
                      <th className="py-3 px-3 text-right">PHÍ QUẢNG CÁO</th>
                      <th className="py-3 px-3 text-right">THỰC NHẬN CỦA SHOP</th>
                      <th className="py-3 px-3 text-center">TRẠNG THÁI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs font-medium">
                    {shopsFinancialList.map(s => (
                      <tr key={s.id} className="hover:bg-slate-50 transition">
                        
                        {/* Gian Hàng */}
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span>{s.name}</span>
                            {s.isMall && (
                              <span className="px-1.5 py-0.2 bg-rose-600 text-white font-black text-[9px] rounded">
                                Mall
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {s.category} &bull; {s.owner.split(' ')[0]}
                          </div>
                        </td>

                        {/* Số Đơn */}
                        <td className="py-3 px-3 text-center">
                          <span className="font-bold text-slate-800">{s.orderCount}</span>
                        </td>

                        {/* SP Bán */}
                        <td className="py-3 px-3 text-center">
                          <span className="font-bold text-slate-800">{s.itemsSoldCount}</span>
                        </td>

                        {/* Doanh Thu GMV */}
                        <td className="py-3 px-3 text-right">
                          <strong className="text-slate-900 font-black">{formatVND(s.gmv)}</strong>
                        </td>

                        {/* % Phí Sàn */}
                        <td className="py-3 px-3 text-center font-bold text-indigo-700">
                          {s.commissionRate.toFixed(1)}%
                        </td>

                        {/* Tiền Phí Sàn */}
                        <td className="py-3 px-3 text-right text-rose-600 font-bold">
                          {formatVND(s.commissionFee)}
                        </td>

                        {/* Phí Quảng Cáo */}
                        <td className="py-3 px-3 text-right">
                          <span className="text-amber-600 font-bold">{formatVND(s.advertisingFee)}</span>
                          <div className="text-[9px] text-slate-400">
                            Top: {formatVND(s.boostFee)} | FS: {formatVND(s.flashSaleFee)}
                          </div>
                        </td>

                        {/* Thực Nhận */}
                        <td className="py-3 px-3 text-right">
                          <strong className="text-emerald-700 font-black text-sm">{formatVND(s.netPayout)}</strong>
                        </td>

                        {/* Trạng Thái */}
                        <td className="py-3 px-3 text-center">
                          {s.settlementStatus === 'DA_QUYET_TOAN' && (
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Đã quyết toán
                            </span>
                          )}
                          {s.settlementStatus === 'CHO_DOI_SOAT' && (
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px] inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" /> Chờ đối soát
                            </span>
                          )}
                          {s.settlementStatus === 'CHUA_CO_DON' && (
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500 font-bold text-[10px]">
                              Chưa có đơn
                            </span>
                          )}
                        </td>

                      </tr>
                    ))}

                    {/* HÀNG TỔNG CỘNG TOÀN SÀN (SUMMARY ROW) */}
                    <tr className="bg-slate-900 text-white font-extrabold text-xs">
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                          <span>TỔNG CỘNG TOÀN SÀN</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-center text-amber-300">
                        {platformTotals.totalOrders}
                      </td>
                      <td className="py-3.5 px-3 text-center text-amber-300">
                        {platformTotals.totalItemsSold}
                      </td>
                      <td className="py-3.5 px-3 text-right text-emerald-400 text-sm">
                        {formatVND(platformTotals.totalGMV)}
                      </td>
                      <td className="py-3.5 px-3 text-center text-cyan-300">
                        {platformCommissionRate.toFixed(1)}%
                      </td>
                      <td className="py-3.5 px-3 text-right text-rose-300">
                        {formatVND(platformTotals.totalCommission)}
                      </td>
                      <td className="py-3.5 px-3 text-right text-amber-300">
                        {formatVND(platformTotals.totalAdvertising)}
                      </td>
                      <td className="py-3.5 px-3 text-right text-cyan-300 text-sm font-black">
                        {formatVND(platformTotals.totalSellerPayout)}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="text-[10px] text-slate-300 font-bold">
                          Take-Rate: {platformTotals.takeRate}%
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* CƠ CẤU DOANH THU QUẢNG CÁO & PHÂN BỔ NGÀNH HÀNG */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
              
              {/* Chi tiết nguồn thu phí quảng cáo */}
              <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                    <Megaphone className="w-4 h-4 text-amber-500" />
                    <span>Cơ Cấu Nguồn Thu Phí Quảng Cáo</span>
                  </h4>
                  <span className="text-amber-600 font-black text-xs">
                    Tổng: {formatVND(platformTotals.totalAdvertising)}
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
                    <div>
                      <strong className="text-slate-800 block">1. Phí Dịch Vụ Đẩy Top Tìm Kiếm (Sponsored Boost)</strong>
                      <span className="text-slate-400 text-[10px]">Đấu thầu vị trí hiển thị ưu tiên Top 1 kết quả tìm kiếm</span>
                    </div>
                    <strong className="text-amber-600 font-bold text-sm">
                      {formatVND(shopsFinancialList.reduce((sum, s) => sum + s.boostFee, 0))}
                    </strong>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
                    <div>
                      <strong className="text-slate-800 block">2. Phí Đăng Ký Slot Flash Sale Giờ Vàng</strong>
                      <span className="text-slate-400 text-[10px]">Cố định 100.000₫ / slot khung giờ cao điểm trên trang chủ</span>
                    </div>
                    <strong className="text-amber-600 font-bold text-sm">
                      {formatVND(shopsFinancialList.reduce((sum, s) => sum + s.flashSaleFee, 0))}
                    </strong>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
                    <div>
                      <strong className="text-slate-800 block">3. Phí Duy Trì Gian Hàng NextMall Đối Tác</strong>
                      <span className="text-slate-400 text-[10px]">200.000₫ / tháng cấp huy hiệu Chính Hãng & cam kết chất lượng</span>
                    </div>
                    <strong className="text-amber-600 font-bold text-sm">
                      {formatVND(shopsFinancialList.reduce((sum, s) => sum + s.mallFee, 0))}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Tỷ trọng doanh thu theo từng ngành hàng */}
              <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                    <PieChart className="w-4 h-4 text-indigo-600" />
                    <span>Tỷ Trọng Doanh Thu GMV Theo Ngành Hàng</span>
                  </h4>
                  <span className="text-slate-500 text-[11px] font-bold">4 Ngành Trọng Điểm</span>
                </div>

                <div className="space-y-2.5 text-xs">
                  {[
                    { label: 'Gia Dụng & Bếp Thông Minh', color: 'bg-amber-500', cat: 'Gia Dụng & Bếp' },
                    { label: 'Thời Trang & Sneaker', color: 'bg-rose-500', cat: 'Thời Trang & Sneaker' },
                    { label: 'Điện Tử & Thiết Bị Số', color: 'bg-blue-500', cat: 'Điện Tử & Thiết Bị Số' },
                    { label: 'Balo, Túi Xách & Tiện Ích', color: 'bg-emerald-500', cat: 'Balo, Túi Xách & Phụ Kiện' }
                  ].map((catItem, idx) => {
                    const catGMV = shopsFinancialList
                      .filter(s => s.category.includes(catItem.cat) || catItem.cat.includes(s.category))
                      .reduce((sum, s) => sum + s.gmv, 0);
                    const percent = platformTotals.totalGMV > 0
                      ? Math.round((catGMV / platformTotals.totalGMV) * 100)
                      : 0;

                    return (
                      <div key={idx} className="space-y-1">
                        <div className="flex justify-between items-center text-[11px]">
                          <span className="font-semibold text-slate-700">{catItem.label}</span>
                          <strong className="text-slate-900">{formatVND(catGMV)} ({percent}%)</strong>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full ${catItem.color} transition-all duration-500`}
                            style={{ width: `${percent > 0 ? percent : 2}%` }}
                          ></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>

          </div>
        )}

        {/* TAB 6: KIỂM DUYỆT & PHÊ DUYỆT FLASH SALE TOÀN SÀN */}
        {activeTab === 'flash_sales' && (
          <div className="bg-white p-6 rounded-b-2xl border-x border-b border-slate-200 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
                  <Flame className="w-5 h-5 text-rose-600" />
                  <span>Xét Duyệt Đăng Ký Flash Sale Toàn Sàn</span>
                </h2>
                <p className="text-slate-500 text-[11px] mt-0.5">
                  Chủ shop đăng ký sản phẩm tham gia Flash Sale theo % sale. Admin kiểm duyệt để kích hoạt huy hiệu ⚡ FLASH SALE toàn sàn.
                </p>
              </div>

              {/* Bộ lọc trạng thái */}
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold self-start">
                <button
                  onClick={() => setFsFilterStatus('ALL')}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    fsFilterStatus === 'ALL' ? 'bg-white shadow-xs text-slate-900 font-black' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Tất cả ({flashSaleRequests.length})
                </button>
                <button
                  onClick={() => setFsFilterStatus('PENDING')}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1 ${
                    fsFilterStatus === 'PENDING' ? 'bg-amber-500 text-white shadow-xs font-black' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span>Chờ duyệt</span>
                  {pendingFsCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-white text-amber-700 text-[10px] font-black">
                      {pendingFsCount}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setFsFilterStatus('APPROVED')}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    fsFilterStatus === 'APPROVED' ? 'bg-emerald-600 text-white shadow-xs font-black' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Đã duyệt ({approvedFsCount})
                </button>
                <button
                  onClick={() => setFsFilterStatus('REJECTED')}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    fsFilterStatus === 'REJECTED' ? 'bg-rose-600 text-white shadow-xs font-black' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Từ chối ({rejectedFsCount})
                </button>
              </div>
            </div>

            {/* Bảng danh sách yêu cầu Flash Sale */}
            {(() => {
              const filteredList = flashSaleRequests.filter(r => {
                if (fsFilterStatus === 'ALL') return true;
                return r.status === fsFilterStatus;
              });

              if (filteredList.length === 0) {
                return (
                  <div className="py-16 text-center text-slate-400 space-y-3 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
                    <Flame className="w-12 h-12 text-slate-300 mx-auto" />
                    <div className="font-bold text-slate-700 text-sm">Chưa có yêu cầu Flash Sale nào trong mục này</div>
                    <p className="text-xs text-slate-400 max-w-sm mx-auto">
                      Khi các chủ shop gửi đăng ký tham gia Flash Sale cùng mức % giảm giá, danh sách xét duyệt sẽ xuất hiện tại đây.
                    </p>
                  </div>
                );
              }

              return (
                <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-3.5">Gian Hàng & Sản Phẩm</th>
                        <th className="p-3.5">Khung Giờ Flash Sale</th>
                        <th className="p-3.5 text-right">Giá Gốc</th>
                        <th className="p-3.5 text-right">Giá Flash Sale</th>
                        <th className="p-3.5 text-center">Mức Giảm</th>
                        <th className="p-3.5 text-center">SL Cam Kết</th>
                        <th className="p-3.5 text-center">Ngày Đăng Ký</th>
                        <th className="p-3.5 text-center">Trạng Thái</th>
                        <th className="p-3.5 text-center">Hành Động Xét Duyệt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {filteredList.map((req) => (
                        <tr key={req.id} className="hover:bg-slate-50/80 transition">
                          <td className="p-3.5">
                            <div className="flex items-center gap-3">
                              <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                                {req.productImage && (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={req.productImage} alt={req.productTitle} className="w-full h-full object-cover" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <span className="font-bold text-slate-900 block truncate max-w-xs">{req.productTitle}</span>
                                <div className="text-[10px] text-indigo-600 font-bold flex items-center gap-1 mt-0.5">
                                  <Store className="w-3 h-3" />
                                  <span>{req.shopName}</span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="p-3.5 text-slate-700 font-semibold">{req.slotName}</td>
                          <td className="p-3.5 text-right text-slate-400 line-through">{formatVND(req.originalPrice)}</td>
                          <td className="p-3.5 text-right font-black text-rose-700">
                            {formatVND(req.flashPrice)}
                          </td>
                          <td className="p-3.5 text-center">
                            <span className="px-2.5 py-0.5 rounded-full font-black text-[10px] bg-rose-100 text-rose-700 border border-rose-200">
                              -{req.discountPercent}%
                            </span>
                          </td>
                          <td className="p-3.5 text-center font-bold text-slate-800">{req.quantityCommitted} sp</td>
                          <td className="p-3.5 text-center text-slate-500 text-[11px]">{req.createdAt}</td>
                          <td className="p-3.5 text-center">
                            {req.status === 'PENDING' && (
                              <span className="px-2.5 py-1 rounded-full font-bold text-[10px] bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-1 shadow-xs">
                                <Clock className="w-3 h-3 text-amber-600 animate-pulse" />
                                <span>Chờ Admin Duyệt</span>
                              </span>
                            )}
                            {req.status === 'APPROVED' && (
                              <span className="px-2.5 py-1 rounded-full font-bold text-[10px] bg-emerald-100 text-emerald-900 border border-emerald-300 inline-flex items-center gap-1 shadow-xs">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                <span>Đã Phê Duyệt</span>
                              </span>
                            )}
                            {req.status === 'REJECTED' && (
                              <span className="px-2.5 py-1 rounded-full font-bold text-[10px] bg-rose-100 text-rose-900 border border-rose-300 inline-flex items-center gap-1 shadow-xs">
                                <XCircle className="w-3 h-3 text-rose-600" />
                                <span>Bị Từ Chối</span>
                              </span>
                            )}
                          </td>
                          <td className="p-3.5 text-center">
                            {req.status === 'PENDING' && (
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => handleApproveFlashSale(req.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] transition shadow-xs cursor-pointer flex items-center gap-1 active:scale-95"
                                  title="Phê duyệt sản phẩm lên Flash Sale toàn sàn"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Phê Duyệt</span>
                                </button>
                                <button
                                  onClick={() => handleRejectFlashSale(req.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 font-bold text-[11px] transition cursor-pointer flex items-center gap-1 active:scale-95"
                                  title="Từ chối yêu cầu này"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Từ Chối</span>
                                </button>
                              </div>
                            )}
                            {req.status === 'APPROVED' && (
                              <button
                                onClick={() => handleRejectFlashSale(req.id)}
                                className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-bold text-[10px] transition cursor-pointer"
                              >
                                Hủy Kích Hoạt
                              </button>
                            )}
                            {req.status === 'REJECTED' && (
                              <button
                                onClick={() => handleApproveFlashSale(req.id)}
                                className="px-2.5 py-1 rounded-lg border border-emerald-300 text-emerald-700 hover:bg-emerald-50 font-bold text-[10px] transition cursor-pointer"
                              >
                                Duyệt Lại
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}

          </div>
        )}

      </div>
    </div>
  );
};
