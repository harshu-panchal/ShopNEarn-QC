import React, { useState, useMemo, useRef, useEffect } from "react";
import Card from "@shared/components/ui/Card";
import Badge from "@shared/components/ui/Badge";
import {
  HiOutlinePlus,
  HiOutlineCube,
  HiOutlineMagnifyingGlass,
  HiOutlineFunnel,
  HiOutlineTrash,
  HiOutlinePencilSquare,
  HiOutlineEye,
  HiOutlinePhoto,
  HiOutlineArchiveBox,
  HiOutlineTag,
  HiOutlineScale,
  HiOutlineArrowPath,
  HiOutlineXMark,
  HiOutlineChevronRight,
  HiOutlineCheckCircle,
  HiOutlineExclamationCircle,
  HiOutlineFolderOpen,
  HiOutlineSwatch,
  HiOutlineSquaresPlus,
  HiOutlineDocumentText,
  HiOutlineArrowUpTray,
} from "react-icons/hi2";
import Modal from "@shared/components/ui/Modal";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate, useSearchParams } from "react-router-dom";
import { sellerApi } from "../services/sellerApi";
import { toast } from "sonner";
import Pagination from "@shared/components/ui/Pagination";

const ProductManagement = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const qFromUrl = searchParams.get("q") || "";

  const [products, setProducts] = useState([]);
  const [dbCategories, setDbCategories] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [summaryStats, setSummaryStats] = useState(null);

  const fetchProducts = async (requestedPage = 1) => {
    setIsLoading(true);
    try {
      const res = await sellerApi.getProducts({
        page: requestedPage,
        limit: pageSize,
        sort: sortBy,
        approvalStatus: filterApproval,
        search: searchTerm,
        category: filterCategory,
        status: filterStatus,
        priceMin: priceMin,
        priceMax: priceMax,
      });
      if (res.data.success) {
        // Backend returns handleResponse(..., { items, page, limit, total, totalPages })
        const payload = res.data.result || {};
        const rawProducts = Array.isArray(payload.items)
          ? payload.items
          : (res.data.results || []);
        const safe = Array.isArray(rawProducts) ? rawProducts : [];
        setProducts(safe);
        if (typeof payload.total === "number") {
          setTotal(payload.total);
        } else {
          setTotal(safe.length);
        }
        if (payload.summary && typeof payload.summary === "object") {
          setSummaryStats({
            total: Number(payload.summary.total) || 0,
            active: Number(payload.summary.active) || 0,
            lowStock: Number(payload.summary.lowStock) || 0,
            outOfStock: Number(payload.summary.outOfStock) || 0,
            draft: Number(payload.summary.draft) || 0,
          });
        } else {
          setSummaryStats(null);
        }
        if (typeof payload.page === "number") {
          setPage(payload.page);
        } else {
          setPage(requestedPage);
        }
      }
    } catch (error) {
      toast.error("Failed to fetch products");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await sellerApi.getCategoryTree();
      if (res.data.success) {
        setDbCategories(res.data.results || res.data.result || []);
      }
    } catch (error) {
      // fail silently
    }
  };

  React.useEffect(() => {
    fetchCategories();
  }, []);

  const categories = dbCategories;

  const [searchTerm, setSearchTerm] = useState(qFromUrl);

  React.useEffect(() => {
    if (qFromUrl !== searchTerm) setSearchTerm(qFromUrl);
  }, [qFromUrl]);

  const [filterCategory, setFilterCategory] = useState("all");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterApproval, setFilterApproval] = useState("all"); // all | approved | pending | rejected
  const [sortBy, setSortBy] = useState("newest");
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterDropdownRef = useRef(null);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [viewingVariants, setViewingVariants] = useState(null);
  const [isVariantsViewModalOpen, setIsVariantsViewModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [modalTab, setModalTab] = useState("general");

  const [isBulkUploadModalOpen, setIsBulkUploadModalOpen] = useState(false);
  const [bulkFile, setBulkFile] = useState(null);
  const [isBulkUploading, setIsBulkUploading] = useState(false);
  const [bulkUploadResult, setBulkUploadResult] = useState(null);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);

  const makeSku = (name, index = 1) => {
    const prefix = String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 5) || "item";
    return `${prefix}-${String(index).padStart(3, "0")}`;
  };

  const isAutoSku = (sku, name, index = 1) =>
    String(sku || "").toLowerCase() === makeSku(name, index);

  const displaySku = (product) =>
    product.sku ||
    (Array.isArray(product.variants) && product.variants.length > 0 && product.variants[0]?.sku) ||
    makeSku(product.name, 1);

  const resolveLowStockThreshold = (product) => {
    const parsed = Number(product?.lowStockAlert);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
  };

  const handleModalScrollWheel = (event) => {
    const container = event.currentTarget;
    if (container.scrollHeight <= container.clientHeight) return;
    container.scrollTop += event.deltaY;
    event.preventDefault();
    event.stopPropagation();
  };

  React.useEffect(() => {
    if (!isProductModalOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isProductModalOpen]);

  // Close filter dropdown on outside click
  React.useEffect(() => {
    if (!isFilterOpen) return;
    const handleClickOutside = (event) => {
      if (
        filterDropdownRef.current &&
        !filterDropdownRef.current.contains(event.target)
      ) {
        setIsFilterOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isFilterOpen]);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      fetchProducts(1);
    }, 400); // Debounce search and filter updates
    return () => clearTimeout(timer);
  }, [searchTerm, filterCategory, filterStatus, filterApproval, priceMin, priceMax, sortBy, pageSize]);

  const [formData, setFormData] = useState({
    name: "",
    slug: "",
    sku: "",
    description: "",
    price: "",
    salePrice: "",
    discountPercent: "",
    bv: "",
    bvPercent: "",
    stock: "",
    lowStockAlert: 5,
    category: "",
    header: "",
    subcategory: "",
    status: "active",
    tags: "",
    weight: "",
    brand: "",
    mainImage: null,
    galleryImages: [],
    variants: [
      { id: Date.now(), name: "", price: "", salePrice: "", discountPercent: "", bv: "", bvPercent: "", stock: "", sku: "" },
    ],
  });

  const safeProducts = useMemo(
    () => (Array.isArray(products) ? products : []),
    [products]
  );

  const filteredProducts = safeProducts;

  const stats = useMemo(
    () => ({
      total:
        summaryStats?.total ??
        (typeof total === "number" ? total : safeProducts.length),
      lowStock:
        summaryStats?.lowStock ??
        safeProducts.filter((p) => p.stock > 0 && p.stock <= resolveLowStockThreshold(p)).length,
      outOfStock:
        summaryStats?.outOfStock ??
        safeProducts.filter((p) => p.stock === 0).length,
      active:
        summaryStats?.active ??
        safeProducts.filter((p) => p.status === "active").length,
      draft:
        summaryStats?.draft ??
        safeProducts.filter((p) => p.status === "inactive").length,
    }),
    [safeProducts, summaryStats, total],
  );

  const ApprovalBadge = ({ approvalStatus }) => {
    const normalized = String(approvalStatus || "approved").toLowerCase();
    if (normalized === "pending") {
      return <Badge variant="warning" className="text-[10px] px-2 py-0.5">Pending Approval</Badge>;
    }
    if (normalized === "rejected") {
      return <Badge variant="error" className="text-[10px] px-2 py-0.5">Rejected</Badge>;
    }
    return <Badge variant="success" className="text-[10px] px-2 py-0.5">Approved</Badge>;
  };

  const handleSave = async () => {
    try {
      if (!formData.name?.trim()) {
        toast.error("Please enter a Product Title");
        return;
      }

      const effectivePrice = (formData.price !== "" && formData.price !== null && formData.price !== undefined)
        ? formData.price
        : formData.variants?.[0]?.price;

      const effectiveStock = (formData.stock !== "" && formData.stock !== null && formData.stock !== undefined)
        ? formData.stock
        : formData.variants?.[0]?.stock;

      if (effectivePrice === "" || effectivePrice === null || effectivePrice === undefined || isNaN(Number(effectivePrice)) || Number(effectivePrice) < 0) {
        toast.error("Please enter a valid price (or variant price)");
        return;
      }

      if (effectiveStock === "" || effectiveStock === null || effectiveStock === undefined || isNaN(Number(effectiveStock)) || Number(effectiveStock) < 0) {
        toast.error("Please enter a valid stock quantity (or variant stock)");
        return;
      }

      // New products must set discount%/BV% explicitly (no flat entry).
      // Existing products may leave them blank to keep their legacy pricing.
      if (!editingItem) {
        if (formData.discountPercent === "" || formData.discountPercent === null || formData.discountPercent === undefined) {
          toast.error("Please enter a Discount % under General Info");
          return;
        }
        if (formData.bvPercent === "" || formData.bvPercent === null || formData.bvPercent === undefined) {
          toast.error("Please enter a Business Volume % under General Info");
          return;
        }
        for (const [idx, variant] of formData.variants.entries()) {
          if (variant.discountPercent === "" || variant.discountPercent === null || variant.discountPercent === undefined) {
            toast.error(`Please enter a Discount % for variant ${idx + 1}${variant.name ? ` (${variant.name})` : ""}`);
            return;
          }
          if (variant.bvPercent === "" || variant.bvPercent === null || variant.bvPercent === undefined) {
            toast.error(`Please enter a BV % for variant ${idx + 1}${variant.name ? ` (${variant.name})` : ""}`);
            return;
          }
        }
      }

      if (!formData.header) {
        toast.error("Please select a Main Group (Header) under Groups tab");
        return;
      }

      if (!formData.category) {
        toast.error("Please select a Specific Category under Groups tab");
        return;
      }

      const selectedHeader = categories.find(h => String(h._id || h.id) === String(formData.header));
      const selectedCat = selectedHeader?.children?.find(c => String(c._id || c.id) === String(formData.category));
      const subcategoriesList = selectedCat?.children || [];

      let finalSubcategory = formData.subcategory;
      if (subcategoriesList.length > 0) {
        if (!finalSubcategory) {
          toast.error("Please select a Sub-Category under Groups tab");
          return;
        }
      } else {
        if (!finalSubcategory) {
          finalSubcategory = formData.category;
        }
      }

      const data = new FormData();
      data.append("name", formData.name);
      data.append("slug", formData.slug);
      data.append("sku", formData.sku);
      data.append("description", formData.description);
      data.append("price", Number(effectivePrice));
      // salePrice/bv are derived server-side from discountPercent/bvPercent.
      if (formData.discountPercent !== "" && formData.discountPercent !== null && formData.discountPercent !== undefined) {
        data.append("discountPercent", Number(formData.discountPercent));
      }
      if (formData.bvPercent !== "" && formData.bvPercent !== null && formData.bvPercent !== undefined) {
        data.append("bvPercent", Number(formData.bvPercent));
      }
      data.append("stock", Number(effectiveStock));
      data.append("headerId", formData.header);
      data.append("categoryId", formData.category);
      data.append("subcategoryId", finalSubcategory);
      data.append("status", formData.status);
      data.append("brand", formData.brand);
      data.append("weight", formData.weight);
      data.append("tags", formData.tags);
      data.append("variants", JSON.stringify(formData.variants));

      if (formData.mainImageFile) {
        data.append("mainImage", formData.mainImageFile);
      } else if (
        formData.mainImage &&
        typeof formData.mainImage === "string" &&
        !formData.mainImage.startsWith("data:")
      ) {
        data.append("mainImage", formData.mainImage);
      }

      const existingGallery = (formData.galleryImages || []).filter(
        (url) => typeof url === "string" && !url.startsWith("data:"),
      );
      data.append("existingGalleryImages", JSON.stringify(existingGallery));

      if (formData.galleryFiles && formData.galleryFiles.length > 0) {
        formData.galleryFiles.forEach((file) => data.append("galleryImages", file));
      }

      if (editingItem) {
        const response = await sellerApi.updateProduct(editingItem._id || editingItem.id, data);
        const approvalStatus = response?.data?.result?.approvalStatus;
        if (approvalStatus === "pending") {
          toast.success("Product changes submitted for admin approval");
        } else {
          toast.success(response?.data?.message || "Product updated successfully");
        }
      } else {
        const response = await sellerApi.createProduct(data);
        const approvalStatus = response?.data?.result?.approvalStatus;
        if (approvalStatus === "pending") {
          toast.success("Product submitted for admin approval");
        } else {
          toast.success(response?.data?.message || "Product created successfully");
        }
      }

      setIsProductModalOpen(false);
      setEditingItem(null);
      fetchProducts();
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to save product");
    }
  };

  const handleImageUpload = (e, type) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onloadend = () => {
        if (type === "main") {
          setFormData({ ...formData, mainImage: reader.result, mainImageFile: file });
        } else {
          setFormData({
            ...formData,
            galleryImages: [...formData.galleryImages, reader.result],
            galleryFiles: [...(formData.galleryFiles || []), file]
          });
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const exportProducts = () => {
    console.log("Exporting products...");
    alert("Exporting " + safeProducts.length + " products as CSV (Simulation)");
  };

  const handleDeleteClick = (product) => {
    setItemToDelete(product);
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    try {
      await sellerApi.deleteProduct(itemToDelete._id || itemToDelete.id);
      toast.success("Product deleted successfully");
      setIsDeleteModalOpen(false);
      setItemToDelete(null);
      fetchProducts();
    } catch (error) {
      toast.error("Failed to delete product");
    }
  };

  const handlePublishDraft = async (product) => {
    try {
      const data = new FormData();
      data.append("status", "active");
      
      const response = await sellerApi.updateProduct(product._id || product.id, data);
      const approvalStatus = response?.data?.result?.approvalStatus;
      if (approvalStatus === "pending") {
        toast.success("Product submitted for admin approval");
      } else {
        toast.success("Product published successfully");
      }
      fetchProducts();
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to publish product");
    }
  };

  const openEditModal = (item = null) => {
    if (item) {
      let headerVal = item.headerId?._id || (typeof item.headerId === "string" ? item.headerId : "");
      let categoryVal = item.categoryId?._id || (typeof item.categoryId === "string" ? item.categoryId : "");
      let subcategoryVal = item.subcategoryId?._id || (typeof item.subcategoryId === "string" ? item.subcategoryId : "");

      if (categories && categories.length > 0) {
        if (subcategoryVal) {
          for (const h of categories) {
            for (const c of (h.children || [])) {
              if ((c.children || []).some((sc) => String(sc._id || sc.id) === String(subcategoryVal))) {
                if (!categoryVal) categoryVal = String(c._id || c.id);
                if (!headerVal) headerVal = String(h._id || h.id);
              }
            }
          }
        }
        if (categoryVal) {
          for (const h of categories) {
            if ((h.children || []).some((c) => String(c._id || c.id) === String(categoryVal))) {
              if (!headerVal) headerVal = String(h._id || h.id);
            }
          }
        }
      }

      const initialPrice = (item.price !== undefined && item.price !== null && item.price !== "")
        ? item.price
        : (item.variants?.[0]?.price ?? "");

      const initialStock = (item.stock !== undefined && item.stock !== null && item.stock !== "")
        ? item.stock
        : (item.variants?.[0]?.stock ?? "");

      setFormData({
        name: item.name || "",
        slug: item.slug || "",
        sku: item.sku || "",
        description: item.description || "",
        price: initialPrice,
        salePrice: item.salePrice || "",
        discountPercent: item.discountPercent !== undefined && item.discountPercent !== null ? item.discountPercent : "",
        bv: item.bv !== undefined && item.bv !== null ? item.bv : "",
        bvPercent: item.bvPercent !== undefined && item.bvPercent !== null ? item.bvPercent : "",
        stock: initialStock,
        lowStockAlert: item.lowStockAlert || 5,
        header: headerVal,
        category: categoryVal,
        subcategory: subcategoryVal,
        status: item.status || "active",
        tags: Array.isArray(item.tags) ? item.tags.join(", ") : item.tags || "",
        weight: item.weight || "",
        brand: item.brand || "",
        mainImage: item.mainImage || null,
        mainImageFile: null,
        galleryImages: item.galleryImages || [],
        galleryFiles: [],
        variants: (item.variants && item.variants.length > 0) ? item.variants.map(v => ({
          ...v,
          id: v._id || Date.now(),
          bv: v.bv !== undefined && v.bv !== null ? v.bv : "",
          discountPercent: v.discountPercent !== undefined && v.discountPercent !== null ? v.discountPercent : "",
          bvPercent: v.bvPercent !== undefined && v.bvPercent !== null ? v.bvPercent : "",
        })) : [
          {
            id: Date.now(),
            name: "",
            price: initialPrice || "",
            salePrice: item.salePrice || "",
            discountPercent: item.discountPercent !== undefined && item.discountPercent !== null ? item.discountPercent : "",
            bv: item.bv !== undefined && item.bv !== null ? item.bv : "",
            bvPercent: item.bvPercent !== undefined && item.bvPercent !== null ? item.bvPercent : "",
            stock: initialStock || "",
            sku: item.sku || "",
          },
        ],
      });
      setEditingItem(item);
    } else {
      setFormData({
        name: "",
        slug: "",
        sku: "",
        description: "",
        price: "",
        salePrice: "",
        discountPercent: "",
        bv: "",
        bvPercent: "",
        stock: "",
        lowStockAlert: 5,
        header: "",
        category: "",
        subcategory: "",
        status: "active",
        tags: "",
        weight: "",
        brand: "",
        mainImage: null,
        galleryImages: [],
        variants: [
          {
            id: Date.now(),
            name: "",
            price: "",
            salePrice: "",
            discountPercent: "",
            bv: "",
            bvPercent: "",
            stock: "",
            sku: "",
          },
        ],
      });
      setEditingItem(null);
    }
    setModalTab("general");
    setIsProductModalOpen(true);
  };

  return (
    <div className="space-y-6 pb-16">

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            Product List
            <Badge
              variant="primary"
              className="text-[9px] px-1.5 py-0 font-bold tracking-wider uppercase">
              Live
            </Badge>
          </h1>
          <p className="text-gray-500 mt-1">
            Track your items, prices, and how many are left in stock.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsBulkUploadModalOpen(true)}
            className="flex items-center gap-2 bg-white text-slate-800 border border-slate-200 px-4 py-2 rounded-lg hover:bg-slate-50 transition-colors shadow-sm font-semibold text-sm"
          >
            <HiOutlineArrowUpTray className="h-5 w-5 text-slate-500" />
            Bulk Upload
          </button>
          <button
            onClick={() => navigate("/seller/products/add")}
            className="flex items-center gap-2 bg-black text-primary-foreground px-4 py-2 rounded-lg hover:bg-brand-700 transition-colors font-semibold text-sm"
          >
            <HiOutlinePlus className="h-5 w-5" />
            Add New Product
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          {
            label: "All Items",
            val: stats.total,
            icon: HiOutlineCube,
            color: "text-brand-600",
            bg: "bg-brand-50",
            status: "All",
          },
          {
            label: "Active Items",
            val: stats.active,
            icon: HiOutlineCheckCircle,
            color: "text-brand-600",
            bg: "bg-brand-50",
            status: "Active",
          },
          {
            label: "Draft Items",
            val: stats.draft,
            icon: HiOutlineDocumentText,
            color: "text-slate-600",
            bg: "bg-slate-50",
            status: "Draft",
          },
          {
            label: "Low Stock",
            val: stats.lowStock,
            icon: HiOutlineExclamationCircle,
            color: "text-amber-600",
            bg: "bg-amber-50",
            status: "Low Stock",
          },
          {
            label: "Out of Stock",
            val: stats.outOfStock,
            icon: HiOutlineArchiveBox,
            color: "text-rose-600",
            bg: "bg-rose-50",
            status: "Out of Stock",
          },
        ].map((stat, i) => (
          <Card
            key={i}
            className={cn(
              "border-none shadow-sm ring-1 ring-slate-100 p-4 relative overflow-hidden group cursor-pointer",
              filterStatus === stat.status && "ring-2 ring-brand-500",
            )}
            onClick={() => setFilterStatus(stat.status)}
          >
            <div className="flex items-center gap-3">
              <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110 duration-300", stat.bg, stat.color)}>
                <stat.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="ds-label">{stat.label}</p>
                <h4 className="ds-stat-medium">{stat.val}</h4>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Toolbox */}

      <Card className="border-none shadow-sm ring-1 ring-slate-100 p-3 bg-white/60 backdrop-blur-xl">
        <div className="flex flex-col lg:flex-row gap-3 items-center">
          <div className="relative flex-1 group w-full">
            <HiOutlineMagnifyingGlass className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 group-focus-within:text-primary transition-all" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                const value = e.target.value;
                setSearchTerm(value);
                const next = new URLSearchParams(searchParams);
                if (value) next.set("q", value);
                else next.delete("q");
                setSearchParams(next);
              }}
              placeholder="Search by name, SKU or slug..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-100/50 border-none rounded-xl text-xs font-semibold text-slate-700 placeholder:text-slate-400 focus:ring-2 focus:ring-primary/5 transition-all outline-none"
            />
          </div>
          <div className="flex gap-2 shrink-0 w-full lg:w-auto">
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="flex-1 lg:flex-none px-4 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-primary/5 outline-none appearance-none cursor-pointer"
            >
              <option value="all">All Categories</option>
              {categories.map((h) => (
                <optgroup key={h._id || h.id} label={h.name}>
                  <option value={h._id || h.id}>All {h.name}</option>
                  {(h.children || []).map((c) => (
                    <option key={c._id || c.id} value={c._id || c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <select
              value={filterApproval}
              onChange={(e) => setFilterApproval(e.target.value)}
              className="flex-1 lg:flex-none px-4 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-primary/5 outline-none appearance-none cursor-pointer"
              aria-label="Filter by approval status"
              title="Approval"
            >
              <option value="all">All Approvals</option>
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
            </select>
            <button
              onClick={() => setIsFilterOpen((prev) => !prev)}
              className="flex items-center space-x-2 px-4 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50 transition-all"
            >
              <HiOutlineFunnel className="h-4 w-4" />
              <span>Filters</span>
            </button>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="flex-1 lg:flex-none px-4 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-primary/5 outline-none appearance-none cursor-pointer"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name-asc">Name A-Z</option>
              <option value="name-desc">Name Z-A</option>
              <option value="price-asc">Price Low-High</option>
              <option value="price-desc">Price High-Low</option>
              <option value="stock-asc">Stock Low-High</option>
              <option value="stock-desc">Stock High-Low</option>
            </select>
          </div>
        </div>
      </Card>


      {/* Product Table */}

      <Card className="border-none shadow-xl ring-1 ring-slate-100 overflow-hidden rounded-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50 border-b border-slate-100">
                <th className="px-6 py-3 text-left text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Product
                </th>
                <th className="px-6 py-3 text-left text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Product Code
                </th>
                <th className="px-6 py-3 text-left text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Header
                </th>
                <th className="px-6 py-3 text-left text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Category
                </th>
                <th className="px-6 py-3 text-left text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Subcategory
                </th>
                <th className="px-6 py-3 text-center text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Variant
                </th>
                <th className="px-6 py-3 text-center text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Approval
                </th>
                <th className="px-6 py-3 text-right text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((p) => (
                <tr
                  key={p._id || p.id}
                  className="hover:bg-gray-50/50 transition-colors group border-b border-gray-100 last:border-b-0">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-4">
                      <div className="h-14 w-14 rounded-lg overflow-hidden bg-slate-100 ring-1 ring-slate-200">
                        <img
                          src={
                            p.mainImage ||
                            p.image ||
                            "https://images.unsplash.com/photo-1550989460-0adf9ea622e2?auto=format&fit=crop&q=80&w=400&h=400"
                          }
                          alt={p.name}
                          className="h-full w-full object-cover group-hover:scale-110 transition-transform duration-500"
                        />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-900">
                          {p.name}
                        </p>
                        {String(p.approvalStatus || "").toLowerCase() === "pending" ? (
                          <p className="text-[10px] font-medium text-amber-600">
                            Hidden from customers until admin approval.
                          </p>
                        ) : null}
                        {String(p.approvalStatus || "").toLowerCase() === "rejected" ? (
                          <p className="text-[10px] font-medium text-rose-600">
                            {p.approvalNote ? `Rejected: ${p.approvalNote}` : "Rejected by admin. Update and resubmit."}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="text-sm font-medium text-slate-900">
                      {displaySku(p)}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-left">
                    <div className="flex flex-col">
                      <span className="text-xs font-medium text-slate-900 uppercase tracking-tight bg-slate-100 px-3 py-0.5 rounded-full w-fit">
                        {p.headerId?.name || "N/A"}
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="text-sm font-medium text-slate-900">
                      {p.categoryId?.name || "N/A"}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className="text-sm font-medium text-slate-900">
                      {p.subcategoryId?.name || "N/A"}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-center">
                    {p.variants?.length > 0 ? (
                      <div
                        onClick={() => {
                          setViewingVariants(p);
                          setIsVariantsViewModalOpen(true);
                        }}
                        className="flex flex-col items-center cursor-pointer hover:bg-slate-50 p-1.5 rounded-xl transition-all active:scale-95 group"
                      >
                        <Badge
                          variant="indigo"
                          className="text-xs font-medium px-3 py-0.5 group-hover:shadow-sm transition-all"
                        >
                          {p.variants.length} VARIANTS
                        </Badge>
                      </div>
                    ) : (
                      <span className="text-xs font-medium text-slate-400 bg-slate-50 border border-slate-100 px-2 py-1 rounded italic">
                        None
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <ApprovalBadge approvalStatus={p.approvalStatus} />
                      {p.approvalReviewedAt ? (
                        <span className="text-[10px] text-slate-400">
                          Reviewed
                        </span>
                      ) : p.approvalRequestedAt ? (
                        <span className="text-[10px] text-slate-400">
                          Submitted
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end space-x-2">
                      {p.status === "inactive" && (
                        <button
                          onClick={() => handlePublishDraft(p)}
                          title="Publish"
                          className="p-1 hover:text-emerald-600 rounded-lg transition-all text-slate-500">
                          <HiOutlineCheckCircle className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        onClick={() => openEditModal(p)}
                        className="p-1 hover:text-brand-600 rounded-lg transition-all text-slate-500">
                        <HiOutlinePencilSquare className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteClick(p)}
                        className="p-1 hover:text-rose-600 rounded-lg transition-all text-slate-500">
                        <HiOutlineTrash className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>


      {isFilterOpen && (
        <div
          ref={filterDropdownRef}
          className="absolute z-[9999] right-36 top-[350px] w-64 rounded-xl border border-slate-200 bg-white shadow-xl p-4 space-y-3"
        >
          <div>
            <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-[0.18em] mb-1">
              Status
            </p>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-primary/10 outline-none bg-white"
            >
              <option value="All">All</option>
              <option value="Active">Active</option>
              <option value="Draft">Draft</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-[0.18em] mb-1">
                Min Price
              </p>
              <input
                type="number"
                value={priceMin}
                onChange={(e) => setPriceMin(e.target.value)}
                placeholder="e.g. 100"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-primary/10 outline-none bg-white"
              />
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-[0.18em] mb-1">
                Max Price
              </p>
              <input
                type="number"
                value={priceMax}
                onChange={(e) => setPriceMax(e.target.value)}
                placeholder="e.g. 1000"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-primary/10 outline-none bg-white"
              />
            </div>
          </div>
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => {
                setFilterCategory("all");
                setFilterStatus("All");
                setFilterApproval("all");
                setPriceMin("");
                setPriceMax("");
                setSearchTerm("");
                setSearchParams({});
              }}
              className="text-[11px] font-bold text-slate-600 hover:text-slate-700"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setIsFilterOpen(false)}
              className="px-3 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              Done
            </button>
          </div>
        </div>
      )}

      <div className="mt-4">
        <Pagination
          page={page}
          totalPages={Math.ceil(total / pageSize) || 1}
          total={total}
          pageSize={pageSize}
          onPageChange={(p) => fetchProducts(p)}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setPage(1);
            fetchProducts(1);
          }}
          loading={isLoading}
        />
      </div>

      {/* Edit Modal (Copy from Admin) */}
      <AnimatePresence>
        {isProductModalOpen && (
          <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 lg:p-12 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-md"
              onClick={() => setIsProductModalOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="w-full max-w-5xl relative z-10 bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh-2rem)]">
              {/* Modal Header */}
              <div className="flex items-center justify-between p-6 border-b border-slate-100">
                <div className="flex items-center space-x-3">
                  <div className="h-10 w-10 bg-slate-900 text-white rounded-xl flex items-center justify-center">
                    <HiOutlineCube className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">
                      Edit Product
                    </h3>
                    <div className="flex items-center space-x-2 mt-0.5">
                      <Badge
                        variant="primary"
                        className="text-[7px] font-bold uppercase tracking-widest px-1 bg-brand-100 text-brand-700">
                        SELLER
                      </Badge>
                      <HiOutlineChevronRight className="h-2.5 w-2.5 text-slate-300" />
                      <span className="text-xs font-bold text-slate-600 uppercase tracking-widest">
                        {formData.sku || "PENDING SKU"}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setIsProductModalOpen(false)}
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-600">
                  <HiOutlineXMark className="h-5 w-5" />
                </button>
              </div>

              <div className="flex flex-col lg:flex-row flex-1 min-h-0 overflow-hidden">
                {/* Modal Sidebar Tabs */}
                <div
                  className="lg:w-1/4 bg-slate-50/50 border-r border-slate-100 p-4 space-y-1 overflow-y-auto min-h-0"
                  onWheel={handleModalScrollWheel}>
                  {[
                    {
                      id: "general",
                      label: "General Info",
                      icon: HiOutlineTag,
                    },
                    {
                      id: "variants",
                      label: "Item Variants",
                      icon: HiOutlineSwatch,
                    },
                    {
                      id: "category",
                      label: "Groups",
                      icon: HiOutlineFolderOpen,
                    },
                    { id: "media", label: "Photos", icon: HiOutlinePhoto },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setModalTab(tab.id)}
                      className={cn(
                        "w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-xs font-bold transition-all text-left",
                        modalTab === tab.id
                          ? "bg-white text-primary shadow-sm ring-1 ring-slate-100"
                          : "text-slate-600 hover:bg-slate-100",
                      )}>
                      <tab.icon className="h-4 w-4" />
                      <span>{tab.label}</span>
                    </button>
                  ))}

                  <div className="pt-8 px-4">
                    <div className="p-4 bg-brand-50 rounded-2xl border border-brand-100">
                      <p className="text-[9px] font-bold text-brand-600 uppercase tracking-widest mb-1">
                        Status
                      </p>
                      <select
                        value={formData.status}
                        onChange={(e) =>
                          setFormData({ ...formData, status: e.target.value })
                        }
                        className="w-full bg-transparent border-none text-xs font-bold text-brand-700 outline-none p-0 cursor-pointer focus:ring-0">
                        <option value="active">PUBLISHED</option>
                        <option value="inactive">DRAFT</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Modal Content Area */}
                <div
                  className="flex-1 p-8 overflow-y-auto min-h-0 overscroll-contain custom-scrollbar"
                  onWheel={handleModalScrollWheel}>
                  {modalTab === "general" && (
                    <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-1.5 flex flex-col">
                          <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                            Product Title
                          </label>
                          <input
                            value={formData.name}
                            onChange={(e) => {
                              const nextName = e.target.value;
                              setFormData((prev) => ({
                                ...prev,
                                name: nextName,
                                sku:
                                  !prev.sku || isAutoSku(prev.sku, prev.name, 1)
                                    ? makeSku(nextName, 1)
                                    : prev.sku,
                                variants: prev.variants.map((variant, idx) => {
                                  const variantIndex = idx + 1;
                                  const shouldAuto =
                                    !variant.sku ||
                                    isAutoSku(variant.sku, prev.name, variantIndex);
                                  return shouldAuto
                                    ? { ...variant, sku: makeSku(nextName, variantIndex) }
                                    : variant;
                                }),
                              }));
                            }}
                            className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-semibold outline-none ring-primary/5 focus:ring-2"
                            placeholder="e.g. Premium Basmati Rice"
                          />
                        </div>
                        <div className="space-y-1.5 flex flex-col">
                          <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                            Web Address
                          </label>
                          <div className="flex items-center bg-slate-50 rounded-xl px-4 py-2.5">
                            <span className="text-[10px] text-slate-600 font-bold mr-1">
                              /product/
                            </span>
                            <input
                              value={formData.slug}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  slug: e.target.value,
                                })
                              }
                              className="flex-1 bg-transparent border-none text-sm text-slate-600 font-semibold outline-none"
                              placeholder="premium-basmati-rice"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="space-y-1.5 flex flex-col">
                        <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                          About this item
                        </label>
                        <textarea
                          value={formData.description}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              description: e.target.value,
                            })
                          }
                          onWheel={(e) => e.stopPropagation()}
                          onTouchMove={(e) => e.stopPropagation()}
                          className="w-full px-4 py-3 bg-slate-100 border-none rounded-2xl text-sm font-semibold min-h-[160px] max-h-[260px] outline-none resize-none overflow-y-auto custom-scrollbar"
                          placeholder="Describe the item here..."
                        />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-1.5 flex flex-col">
                          <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                            Brand Name
                          </label>
                          <input
                            value={formData.brand}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                brand: e.target.value,
                              })
                            }
                            className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-semibold outline-none ring-primary/5 focus:ring-2"
                            placeholder="e.g. Amul"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="space-y-1.5 flex flex-col">
                          <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Price</label>
                          <div className="w-full px-4 py-2.5 bg-slate-100 rounded-xl text-sm font-bold text-slate-500">
                            ₹{formData.price !== "" && formData.price !== null ? formData.price : "—"}
                          </div>
                        </div>
                        <div className="space-y-1.5 flex flex-col">
                          <label className="text-[10px] sm:text-xs font-bold text-brand-600 uppercase tracking-widest ml-1">
                            Discount %
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={formData.discountPercent}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                discountPercent: e.target.value,
                              })
                            }
                            className="w-full px-4 py-2.5 bg-brand-50/60 border border-brand-100 rounded-xl text-sm font-semibold outline-none ring-brand-500/10 focus:ring-2"
                            placeholder={formData.discountPercent === "" && formData.salePrice ? `Current ₹${formData.salePrice}` : "e.g. 10"}
                          />
                        </div>
                        <div className="space-y-1.5 flex flex-col">
                          <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Sale Price (auto)</label>
                          <div className="w-full px-4 py-2.5 bg-slate-50 border border-slate-100 rounded-xl text-sm font-bold text-brand-600">
                            {formData.discountPercent !== "" && !isNaN(Number(formData.discountPercent)) && formData.price !== ""
                              ? `₹${(Number(formData.price) - (Number(formData.price) * Number(formData.discountPercent)) / 100).toFixed(2)}`
                              : formData.salePrice
                                ? `₹${formData.salePrice} (legacy)`
                                : "—"}
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-1.5 flex flex-col">
                          <label className="text-[10px] sm:text-xs font-bold text-emerald-600 uppercase tracking-widest ml-1">
                            BV %
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={formData.bvPercent}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                bvPercent: e.target.value,
                              })
                            }
                            className="w-full px-4 py-2.5 bg-emerald-50/60 border border-emerald-100 rounded-xl text-sm font-semibold outline-none ring-emerald-500/10 focus:ring-2"
                            placeholder={formData.bvPercent === "" && formData.bv ? `Current ${formData.bv}` : "e.g. 50"}
                          />
                        </div>
                        <div className="space-y-1.5 flex flex-col">
                          <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Business Volume (auto)</label>
                          <div className="w-full px-4 py-2.5 bg-slate-50 border border-slate-100 rounded-xl text-sm font-bold text-emerald-600">
                            {(() => {
                              const effectiveSalePrice = formData.discountPercent !== "" && !isNaN(Number(formData.discountPercent)) && formData.price !== ""
                                ? Number(formData.price) - (Number(formData.price) * Number(formData.discountPercent)) / 100
                                : Number(formData.salePrice || formData.price || 0);
                              if (formData.bvPercent !== "" && !isNaN(Number(formData.bvPercent))) {
                                return `${((effectiveSalePrice * Number(formData.bvPercent)) / 100).toFixed(2)}`;
                              }
                              return formData.bv ? `${formData.bv} (legacy)` : "—";
                            })()}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                  {/* Additional tabs populated as needed */}
                  {modalTab === "category" && (
                    <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-1.5 flex flex-col">
                          <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                            Main Group <span className="text-rose-500">*</span>
                          </label>
                          <select
                            value={formData.header}
                            onChange={(e) =>
                              setFormData({ ...formData, header: e.target.value, category: "", subcategory: "" })
                            }
                            className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-bold outline-none cursor-pointer">
                            <option value="">Select Main Group</option>
                            {categories.map((h) => (
                              <option key={h._id || h.id} value={h._id || h.id}>
                                {h.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1.5 flex flex-col">
                          <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                            Specific Category <span className="text-rose-500">*</span>
                          </label>
                          <select
                            value={formData.category}
                            onChange={(e) =>
                              setFormData({ ...formData, category: e.target.value, subcategory: "" })
                            }
                            disabled={!formData.header}
                            className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-bold outline-none cursor-pointer disabled:opacity-50">
                            <option value="">Select Category</option>
                            {categories
                              .find((h) => (h._id || h.id) === formData.header)
                              ?.children?.map((c) => (
                                <option key={c._id || c.id} value={c._id || c.id}>
                                  {c.name}
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                      <div className="space-y-1.5 flex flex-col">
                        <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                          Sub-Category <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={formData.subcategory}
                          onChange={(e) =>
                            setFormData({ ...formData, subcategory: e.target.value })
                          }
                          disabled={!formData.category}
                          className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-bold outline-none cursor-pointer disabled:opacity-50">
                          <option value="">Select Sub-Category</option>
                          {categories
                            .find((h) => (h._id || h.id) === formData.header)
                            ?.children?.find((c) => (c._id || c.id) === formData.category)
                            ?.children?.map((sc) => (
                              <option key={sc._id || sc.id} value={sc._id || sc.id}>
                                {sc.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {modalTab === "media" && (
                    <div className="space-y-8 animate-in fade-in slide-in-from-right-2 duration-300">
                      <div className="space-y-3">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                          Main Cover Photo
                        </label>
                        <div className="flex flex-col md:flex-row items-start gap-6">
                          <div className="w-48 aspect-square rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 flex flex-col items-center justify-center group hover:border-primary hover:bg-primary/5 transition-all cursor-pointer overflow-hidden relative">
                            <input
                              type="file"
                              className="absolute inset-0 opacity-0 cursor-pointer z-10"
                              onChange={(e) => handleImageUpload(e, "main")}
                            />
                            {formData.mainImage ? (
                              <img src={formData.mainImage} alt="Main Preview" className="w-full h-full object-cover" />
                            ) : (
                              <div className="flex flex-col items-center">
                                <HiOutlinePhoto className="h-10 w-10 text-slate-200" />
                                <p className="text-[10px] text-slate-600 font-bold mt-2">UPLOAD</p>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                          Gallery Photos
                        </label>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                          {(formData.galleryImages || []).map((img, idx) => (
                            <div
                              key={`${img}-${idx}`}
                              className="aspect-square rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 overflow-hidden relative">
                              <img src={img} alt={`Gallery ${idx + 1}`} className="w-full h-full object-cover" />
                            </div>
                          ))}
                          {Array.from({
                            length: Math.max(0, 5 - (formData.galleryImages || []).length),
                          }).map((_, idx) => (
                            <div
                              key={`upload-${idx}`}
                              className="aspect-square rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 flex flex-col items-center justify-center group hover:border-primary hover:bg-primary/5 transition-all cursor-pointer overflow-hidden relative">
                              <input
                                type="file"
                                className="absolute inset-0 opacity-0 cursor-pointer z-10"
                                onChange={(e) => handleImageUpload(e, "gallery")}
                              />
                              <div className="flex flex-col items-center">
                                <HiOutlinePhoto className="h-8 w-8 text-slate-200" />
                                <p className="text-[10px] text-slate-600 font-bold mt-2">UPLOAD</p>
                              </div>
                            </div>
                          ))}
                        </div>
                        <p className="text-[10px] text-slate-500 font-medium">
                          Existing gallery images are shown here. Uploading new images will append them to the gallery.
                        </p>
                      </div>
                    </div>
                  )}

                  {modalTab === "variants" && (
                    <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold">Product Variants</h4>
                        <button
                          type="button"
                          onClick={() =>
                            setFormData((prev) => ({
                              ...prev,
                              variants: [
                                ...prev.variants,
                                {
                                  id: Date.now(),
                                  name: "",
                                  price: "",
                                  salePrice: "",
                                  discountPercent: "",
                                  bv: "",
                                  bvPercent: "",
                                  stock: "",
                                  sku: makeSku(prev.name, prev.variants.length + 1),
                                },
                              ],
                            }))
                          }
                          className="bg-primary/10 text-primary px-3 py-1 rounded-lg text-[10px] font-bold">+ ADD</button>
                      </div>
                      <div className="space-y-3">
                        {formData.variants.map((v, i) => (
                          <div key={v.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-100 grid grid-cols-1 md:grid-cols-6 gap-4 items-end">
                            <div className="md:col-span-2 space-y-1">
                              <label className="text-[8px] font-bold text-slate-600 uppercase tracking-widest ml-1">Variant Name</label>
                              <input value={v.name} onChange={e => {
                                const news = [...formData.variants];
                                news[i].name = e.target.value;
                                setFormData({ ...formData, variants: news });
                              }} placeholder="e.g. 1kg, 1 pack, 1 liter..." className="w-full bg-white px-3 py-2 rounded-xl text-xs ring-1 ring-slate-100 outline-none" />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[8px] font-bold text-slate-600 uppercase tracking-widest ml-1">Price</label>
                              <input type="number" value={v.price} onChange={e => {
                                const news = [...formData.variants];
                                news[i].price = e.target.value;
                                setFormData({ ...formData, variants: news });
                              }} placeholder="Price" className="w-full bg-white px-3 py-2 rounded-xl text-xs ring-1 ring-slate-100 outline-none" />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[8px] font-bold text-brand-400 uppercase tracking-widest ml-1">Discount %</label>
                              <input type="number" min="0" max="100" value={v.discountPercent ?? ''} onChange={e => {
                                const news = [...formData.variants];
                                news[i].discountPercent = e.target.value;
                                setFormData({ ...formData, variants: news });
                              }} placeholder={(v.discountPercent === '' || v.discountPercent === undefined) && v.salePrice ? `₹${v.salePrice}` : 'e.g. 10'} className="w-full bg-brand-50/50 px-3 py-2 rounded-xl text-xs ring-1 ring-brand-100 text-brand-700 outline-none" />
                              <p className="text-[8px] font-bold text-slate-400 ml-1">
                                {v.discountPercent !== '' && v.discountPercent !== undefined && !isNaN(Number(v.discountPercent)) && v.price !== ''
                                  ? `→ ₹${(Number(v.price || 0) - (Number(v.price || 0) * Number(v.discountPercent)) / 100).toFixed(2)}`
                                  : ''}
                              </p>
                            </div>
                            <div className="space-y-1">
                              <label className="text-[8px] font-bold text-emerald-600 uppercase tracking-widest ml-1">BV %</label>
                              <input type="number" min="0" max="100" value={v.bvPercent ?? ''} onChange={e => {
                                const news = [...formData.variants];
                                news[i].bvPercent = e.target.value;
                                setFormData({ ...formData, variants: news });
                              }} placeholder={(v.bvPercent === '' || v.bvPercent === undefined) && v.bv ? `${v.bv}` : 'e.g. 50'} className="w-full bg-emerald-50/50 px-3 py-2 rounded-xl text-xs ring-1 ring-emerald-100 text-emerald-700 outline-none" />
                              <p className="text-[8px] font-bold text-slate-400 ml-1">
                                {(() => {
                                  const vPrice = Number(v.price || 0);
                                  const disc = Number(v.discountPercent || 0);
                                  const effectiveSalePrice = vPrice - (vPrice * disc) / 100;
                                  return v.bvPercent !== '' && v.bvPercent !== undefined && !isNaN(Number(v.bvPercent))
                                    ? `→ ${((effectiveSalePrice * Number(v.bvPercent)) / 100).toFixed(2)}`
                                    : '';
                                })()}
                              </p>
                            </div>
                            <div className="space-y-1">
                              <label className="text-[8px] font-bold text-slate-600 uppercase tracking-widest ml-1">Stock</label>
                              <input type="number" value={v.stock} onChange={e => {
                                const news = [...formData.variants];
                                news[i].stock = e.target.value;
                                setFormData({ ...formData, variants: news });
                              }} placeholder="Stock" className="w-full bg-white px-3 py-2 rounded-xl text-xs ring-1 ring-slate-100 outline-none" />
                            </div>
                            <div className="flex items-center gap-2">
                              <button type="button" onClick={() => {
                                setFormData((prev) => {
                                  const remaining = prev.variants
                                    .map((variant, idx) => ({ variant, oldIndex: idx + 1 }))
                                    .filter((item, idx) => idx !== i)
                                    .map((item, newIdx) => {
                                      const shouldAuto =
                                        !item.variant.sku ||
                                        isAutoSku(item.variant.sku, prev.name, item.oldIndex);
                                      return shouldAuto
                                        ? { ...item.variant, sku: makeSku(prev.name, newIdx + 1) }
                                        : item.variant;
                                    });
                                  return { ...prev, variants: remaining };
                                });
                              }} className="text-rose-500 p-2 hover:bg-rose-50 rounded-lg shrink-0 mb-0.5">
                                <HiOutlineTrash className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-6 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-3">
                <button
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">
                  CLOSE
                </button>
                <button
                  onClick={handleSave}
                  className="bg-slate-900 text-white px-10 py-2.5 rounded-xl text-xs font-bold shadow-xl hover:-translate-y-0.5 transition-all">
                  SAVE CHANGES
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title="Confirm Deletion"
        size="sm"
        footer={
          <div className="flex gap-4 justify-end w-full">
            <button
              onClick={() => setIsDeleteModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-700 transition-colors">
              Cancel
            </button>
            <button
              onClick={confirmDelete}
              className="px-6 py-2.5 bg-rose-600 text-white rounded-xl text-sm font-semibold shadow-lg shadow-rose-100 hover:bg-rose-700 transition-all active:scale-95">
              Delete product
            </button>
          </div>
        }>
        <div className="px-6 py-6 flex flex-col items-center text-center space-y-5">
          <div className="h-18 w-18 md:h-20 md:w-20 bg-rose-50 rounded-full flex items-center justify-center text-rose-500">
            <HiOutlineTrash className="h-9 w-9 md:h-10 md:w-10" />
          </div>
          <div className="space-y-2 max-w-md">
            <h4 className="text-lg font-semibold text-slate-900">
              Are you absolutely sure?
            </h4>
            <p className="text-sm text-slate-600 leading-relaxed">
              This action cannot be undone. This will permanently remove{" "}
              <span className="font-semibold text-slate-900">
                {itemToDelete?.name}
              </span>{" "}
              from the catalog.
            </p>
          </div>
        </div>
      </Modal>

      {/* Viewing Variants Modal */}
      <Modal
        isOpen={isVariantsViewModalOpen}
        onClose={() => setIsVariantsViewModalOpen(false)}
        title="Product Variants Details"
        size="lg"
      >
        <div className="py-2">
          <div className="flex items-center gap-4 mb-6 p-4 bg-slate-50 rounded-2xl border border-slate-100">
            <div className="h-16 w-16 bg-white rounded-xl shadow-sm overflow-hidden flex items-center justify-center border border-slate-100">
              {viewingVariants?.mainImage || viewingVariants?.galleryImages?.[0] || viewingVariants?.image ? (
                <img src={viewingVariants.mainImage || viewingVariants.galleryImages?.[0] || viewingVariants.image} alt="" className="h-full w-full object-cover" />
              ) : (
                <HiOutlineCube className="h-8 w-8 text-slate-200" />
              )}
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900 leading-tight">{viewingVariants?.name}</h3>
              <div className="flex items-center gap-2 mt-1">
                <Badge variant="primary" className="text-[8px] font-bold uppercase tracking-widest px-1.5 py-0.5">{viewingVariants?.categoryId?.name || 'Category'}</Badge>
                <span className="text-xs font-bold text-slate-600 uppercase tracking-widest">Master SKU: {viewingVariants?.sku || viewingVariants?._id?.slice(-6).toUpperCase() || 'N/A'}</span>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-100 shadow-sm bg-white">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-100">
                  <th className="px-6 py-4 text-[10px] font-black text-slate-600 uppercase tracking-widest">Variant Specification</th>
                  <th className="px-6 py-4 text-[10px] font-black text-slate-600 uppercase tracking-widest text-center">Unit Price</th>
                  <th className="px-6 py-4 text-[10px] font-black text-slate-600 uppercase tracking-widest text-center">Available Stock</th>
                  <th className="px-6 py-4 text-[10px] font-black text-slate-600 uppercase tracking-widest text-right">Variant SKU</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {viewingVariants?.variants?.map((v, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/30 transition-all cursor-default">
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="text-xs font-black text-slate-700 group-hover:text-primary transition-colors">{v.name}</span>
                        <span className="text-[9px] text-slate-600 font-bold uppercase tracking-widest mt-0.5">Variation {idx + 1}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <div className="flex flex-col items-center">
                        <span className={cn("text-xs font-bold", v.salePrice > 0 ? "text-slate-600 line-through scale-90" : "text-slate-900")}>₹{v.price}</span>
                        {v.salePrice > 0 && <span className="text-xs font-bold text-brand-600">₹{v.salePrice}</span>}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <Badge variant={v.stock === 0 ? "rose" : v.stock <= 10 ? "amber" : "emerald"} className="text-[10px] font-black uppercase tracking-widest px-2 shadow-sm">
                        {v.stock === 0 ? 'OUT OF STOCK' : `${v.stock} UNITS`}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <span className="text-[10px] font-bold text-slate-600 font-mono tracking-tighter uppercase bg-slate-100 px-2 py-1 rounded-lg">
                        {v.sku || 'N/A'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-8 flex justify-end">
            <button
              onClick={() => setIsVariantsViewModalOpen(false)}
              className="bg-slate-900 text-white px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl hover:-translate-y-0.5 transition-all active:scale-95"
            >
              CLOSE VIEWER
            </button>
          </div>
        </div>
      </Modal>

      {/* Bulk Upload Modal */}
      <Modal
        isOpen={isBulkUploadModalOpen}
        onClose={() => {
          if (!isBulkUploading) {
            setIsBulkUploadModalOpen(false);
            setBulkFile(null);
            setBulkUploadResult(null);
          }
        }}
        title="Bulk Product Upload"
        size="lg"
      >
        <div className="space-y-6 p-4">
          {!bulkUploadResult ? (
            <>
              {/* Step 1: Download Template */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <HiOutlineDocumentText className="h-5 w-5 text-indigo-500" />
                    Step 1: Download Excel Template
                  </h4>
                  <p className="text-xs text-slate-600 font-medium leading-relaxed">
                    Download the customized Excel template preloaded with your store's live categories and structure.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isDownloadingTemplate}
                  onClick={async () => {
                    setIsDownloadingTemplate(true);
                    try {
                      const response = await sellerApi.downloadBulkTemplate();
                      const blob = new Blob([response.data], {
                        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                      });
                      const url = window.URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = "products_bulk_upload_template.xlsx";
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      window.URL.revokeObjectURL(url);
                      toast.success("Template downloaded successfully!");
                    } catch (err) {
                      toast.error("Failed to download template. Please try again.");
                    } finally {
                      setIsDownloadingTemplate(false);
                    }
                  }}
                  className="w-full sm:w-auto px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 transition-colors shadow-sm disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isDownloadingTemplate ? (
                    <>
                      <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
                      Downloading...
                    </>
                  ) : (
                    "Download Template"
                  )}
                </button>
              </div>

              {/* Step 2: Upload File */}
              <div className="space-y-2">
                <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <HiOutlineArrowUpTray className="h-5 w-5 text-emerald-500" />
                  Step 2: Upload Excel File
                </h4>
                
                <div 
                  className={cn(
                    "border-2 border-dashed rounded-xl p-8 text-center flex flex-col items-center justify-center cursor-pointer transition-all",
                    bulkFile ? "border-emerald-500 bg-emerald-50/20" : "border-slate-200 bg-slate-50/50 hover:border-indigo-400 hover:bg-indigo-50/10"
                  )}
                  onClick={() => document.getElementById("bulk-excel-input").click()}
                >
                  <input
                    type="file"
                    id="bulk-excel-input"
                    accept=".xlsx"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setBulkFile(e.target.files[0]);
                      }
                    }}
                  />
                  
                  {bulkFile ? (
                    <>
                      <HiOutlineDocumentText className="h-12 w-12 text-emerald-500 animate-bounce mb-3" />
                      <p className="text-sm font-bold text-slate-800">{bulkFile.name}</p>
                      <p className="text-xs text-slate-500 mt-1 font-semibold">{(bulkFile.size / 1024).toFixed(1)} KB</p>
                      <button 
                        type="button" 
                        onClick={(e) => {
                          e.stopPropagation();
                          setBulkFile(null);
                        }}
                        className="text-rose-500 hover:text-rose-600 hover:underline text-xs font-bold mt-4 flex items-center gap-1"
                      >
                        <HiOutlineXMark className="h-4 w-4" /> Remove File
                      </button>
                    </>
                  ) : (
                    <>
                      <HiOutlineArrowUpTray className="h-10 w-10 text-slate-300 mb-3" />
                      <p className="text-sm font-bold text-slate-800">Drag & drop your Excel template here, or browse files</p>
                      <p className="text-xs text-slate-500 mt-1.5 font-medium">Supports .xlsx templates generated above</p>
                    </>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isBulkUploading}
                  onClick={() => {
                    setIsBulkUploadModalOpen(false);
                    setBulkFile(null);
                  }}
                  className="px-4 py-2 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isBulkUploading || !bulkFile}
                  onClick={async () => {
                    if (!bulkFile) return;
                    setIsBulkUploading(true);
                    try {
                      const data = new FormData();
                      data.append("file", bulkFile);
                      const res = await sellerApi.bulkUploadProducts(data);
                      if (res.data.success) {
                        setBulkUploadResult(res.data.result);
                        toast.success("Spreadsheet processed successfully!");
                        fetchProducts(1);
                      }
                    } catch (err) {
                      toast.error(err.response?.data?.message || "Failed to process bulk upload file.");
                    } finally {
                      setIsBulkUploading(false);
                    }
                  }}
                  className="px-4 py-2 bg-slate-800 text-white hover:bg-slate-900 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 flex items-center gap-2"
                >
                  {isBulkUploading ? (
                    <>
                      <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
                      Uploading & Parsing...
                    </>
                  ) : (
                    "Upload & Process"
                  )}
                </button>
              </div>
            </>
          ) : (
            /* Step 3: Result Summary */
            <div className="space-y-6">
              <div className="text-center p-4 bg-slate-50 rounded-xl border border-slate-100 space-y-4">
                <div className="flex justify-center">
                  {bulkUploadResult.failureCount === 0 ? (
                    <HiOutlineCheckCircle className="h-16 w-16 text-emerald-500" />
                  ) : bulkUploadResult.successCount > 0 ? (
                    <HiOutlineExclamationCircle className="h-16 w-16 text-amber-500" />
                  ) : (
                    <HiOutlineXMark className="h-16 w-16 text-rose-500 border border-rose-500 rounded-full p-2 bg-rose-50" />
                  )}
                </div>
                
                <div>
                  <h3 className="text-lg font-bold text-slate-800">
                    {bulkUploadResult.failureCount === 0 
                      ? "Bulk Upload Completed!" 
                      : bulkUploadResult.successCount > 0 
                        ? "Bulk Upload Completed with Warnings" 
                        : "Bulk Upload Failed"}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 font-semibold leading-relaxed">
                    Here is the import summary from your file.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 max-w-xs mx-auto">
                  <div className="bg-emerald-50 text-emerald-800 rounded-xl p-3 border border-emerald-100">
                    <span className="text-2xl font-black">{bulkUploadResult.successCount}</span>
                    <span className="block text-[9px] font-bold uppercase tracking-wider mt-0.5">Successful</span>
                  </div>
                  <div className="bg-rose-50 text-rose-800 rounded-xl p-3 border border-rose-100">
                    <span className="text-2xl font-black">{bulkUploadResult.failureCount}</span>
                    <span className="block text-[9px] font-bold uppercase tracking-wider mt-0.5">Failed Rows</span>
                  </div>
                </div>
              </div>

              {/* Warnings List */}
              {bulkUploadResult.warnings && bulkUploadResult.warnings.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-amber-800 uppercase tracking-widest ml-1">Warnings ({bulkUploadResult.warnings.length})</h4>
                  <div className="max-h-40 overflow-y-auto border border-amber-100 bg-amber-50/20 rounded-xl p-3 custom-scrollbar">
                    <ul className="list-disc pl-4 space-y-1">
                      {bulkUploadResult.warnings.map((warn, index) => (
                        <li key={index} className="text-xs text-amber-700 font-semibold leading-relaxed">{warn}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Error Details */}
              {bulkUploadResult.errors && bulkUploadResult.errors.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-rose-800 uppercase tracking-widest ml-1">Failed Row Details ({bulkUploadResult.errors.length})</h4>
                  <div className="max-h-56 overflow-y-auto border border-rose-100 rounded-xl overflow-hidden custom-scrollbar">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-rose-50/50 text-rose-900 border-b border-rose-100 font-bold">
                          <th className="p-3 w-16 text-center">Row</th>
                          <th className="p-3 w-48">Product Reference</th>
                          <th className="p-3">Error Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rose-50 font-medium">
                        {bulkUploadResult.errors.map((err, index) => (
                          <tr key={index} className="hover:bg-rose-50/10 text-rose-800">
                            <td className="p-3 text-center font-bold text-rose-600 bg-rose-50/20">{err.row}</td>
                            <td className="p-3 font-semibold truncate max-w-[12rem]">{err.productName}</td>
                            <td className="p-3 text-slate-700 font-semibold">{err.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Close Button */}
              <div className="flex justify-end pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsBulkUploadModalOpen(false);
                    setBulkFile(null);
                    setBulkUploadResult(null);
                  }}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold transition-colors shadow-sm"
                >
                  Close & Refresh list
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div >
  );
};

export default ProductManagement;
