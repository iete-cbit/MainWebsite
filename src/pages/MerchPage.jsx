import React, { useState } from 'react';
import { Search, Star, Check, ShoppingCart, ShieldCheck, X } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';
import { computePlanDiscount } from '../utils/pricing';

const CATEGORIES = ['All', 'Hoodies & Sweatshirts', 'T-Shirts & Polos', 'Accessories & Kits'];

export default function MerchPage({ cartCount, onAddToCart, onOpenCart }) {
  const { siteData } = useSiteData();
  const student = useStudentProfile();
  const { merchProducts } = siteData;

  const hasActiveMember = Boolean(student?.authed && student?.hasActiveMembership && student?.activeMembership);
  const activePlanId = hasActiveMember ? String(student.activeMembership.planId || '') : '';

  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('featured');
  const [activeProduct, setActiveProduct] = useState(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState('M');
  const [selectedColor, setSelectedColor] = useState('');
  const [addedToast, setAddedToast] = useState('');

  const openQuickView = (product) => {
    setActiveProduct(product);
    setActivePhotoIdx(0);
    setSelectedSize(product.sizes.includes('M') ? 'M' : product.sizes[0]);
    setSelectedColor(product.colors[0]);
  };

  const handleQuickAdd = (product, size, color) => {
    onAddToCart(product, size || product.sizes[0], color || product.colors[0]);
    setAddedToast(product.title);
    setTimeout(() => setAddedToast(''), 2500);
  };

  let products = merchProducts.filter((p) => {
    const matchCat = category === 'All' || p.category === category;
    const matchSearch =
      !search.trim() ||
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      p.category.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  if (sortBy === 'price-asc') products = [...products].sort((a, b) => a.price - b.price);
  if (sortBy === 'price-desc') products = [...products].sort((a, b) => b.price - a.price);
  if (sortBy === 'rating') products = [...products].sort((a, b) => b.rating - a.rating);

  return (
    <div className="bg-iete-50 min-h-screen">
      {/* Amazon-style Search Bar */}
      <div className="bg-iete-950 text-white py-4">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-stretch md:items-center gap-4 justify-between">
          <h1 className="font-display font-extrabold text-lg shrink-0">
            CBIT IETE <span className="text-iete-300">Merch</span>
          </h1>

          <div className="flex-1 max-w-xl flex rounded-lg overflow-hidden bg-white">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search hoodies, varsity jackets, tees..."
              className="flex-1 px-4 py-2 text-sm text-iete-950 focus:outline-none"
            />
            <div className="bg-iete-300 text-iete-950 px-4 flex items-center justify-center">
              <Search className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>

      {/* Category & Sort Strip */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                  category === cat ? 'bg-iete-950 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="border border-slate-300 rounded-md px-3 py-1.5 bg-white text-xs text-slate-800 font-medium"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="rating">Top Rated</option>
          </select>
        </div>
      </div>

      {cartCount > 0 && (
        <div className="fixed bottom-5 right-5 z-40 bg-iete-950 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 text-xs">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{addedToast ? 'Added to bag' : `${cartCount} ${cartCount === 1 ? 'item' : 'items'} in your bag`}</span>
          <button onClick={onOpenCart} className="font-bold underline text-iete-300 cursor-pointer">
            View Bag
          </button>
        </div>
      )}

      {/* Spacious Product Grid */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-7">
          {products.map((prod) => {
            const mem = activePlanId
              ? computePlanDiscount(prod.price, prod.planDiscounts, activePlanId, { allowLegacyIsfFee: false })
              : null;
            const shownPrice = mem?.hasDiscount ? mem.finalFee : prod.price;
            const strikePrice = mem?.hasDiscount ? prod.price : prod.mrp;
            const discountPct = strikePrice > shownPrice ? Math.round(((strikePrice - shownPrice) / strikePrice) * 100) : 0;
            return (
              <article
                key={prod.id}
                className="bg-white rounded-xl border border-slate-200/80 overflow-hidden flex flex-col hover:shadow-xl transition-shadow"
              >
                <div
                  onClick={() => openQuickView(prod)}
                  className="relative aspect-square bg-iete-50 overflow-hidden cursor-pointer group"
                >
                  <img
                    src={prod.image}
                    alt={prod.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  {discountPct > 0 && (
                    <span className="absolute top-3 left-3 bg-iete-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-xs">
                      {mem?.hasDiscount ? `MEMBER ${mem.label.toUpperCase()}` : `${discountPct}% OFF`}
                    </span>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col space-y-2.5">
                  <h2
                    onClick={() => openQuickView(prod)}
                    className="font-display font-bold text-base text-iete-950 hover:text-iete-600 cursor-pointer leading-snug"
                  >
                    {prod.title}
                  </h2>

                  <div className="flex items-center gap-1.5">
                    <div className="flex text-iete-500">
                      {[...Array(5)].map((_, idx) => (
                        <Star
                          key={idx}
                          className={`w-3.5 h-3.5 ${
                            idx < Math.round(prod.rating) ? 'fill-iete-500' : 'text-slate-300'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-xs text-iete-600 font-medium">({prod.reviews})</span>
                  </div>

                  <div className="flex items-baseline gap-2 pt-1">
                    <span className="font-display font-extrabold text-2xl text-iete-950">
                      {shownPrice === 0 ? 'Free' : `₹${shownPrice}`}
                    </span>
                    {strikePrice > shownPrice && (
                      <span className="text-xs text-slate-400 line-through">₹{strikePrice}</span>
                    )}
                    {mem?.hasDiscount && (
                      <span className="text-[11px] font-bold text-emerald-700">Member price</span>
                    )}
                  </div>

                  {String(prod.pickup ?? '').trim() && (
                    <p className="text-xs text-slate-500 flex-1">{prod.pickup}</p>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <button
                      onClick={() => openQuickView(prod)}
                      className="py-2 rounded-full border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-iete-950 cursor-pointer"
                    >
                      Quick View
                    </button>
                    <button
                      onClick={() => handleQuickAdd(prod, prod.sizes[0], prod.colors[0])}
                      className="py-2 rounded-full bg-iete-600 hover:bg-iete-700 text-xs font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Product Detail Modal */}
      {activeProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setActiveProduct(null)}
        >
          <div
            className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl overflow-hidden grid md:grid-cols-12 modal-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="md:col-span-5 bg-iete-50 flex flex-col items-center justify-center p-6 gap-3">
              {(() => {
                const gallery = activeProduct.images?.length
                  ? activeProduct.images
                  : [activeProduct.image];
                const shown = gallery[activePhotoIdx] || gallery[0];
                return (
                  <>
                    <img
                      src={shown}
                      alt={activeProduct.title}
                      className="w-full aspect-square rounded-xl object-cover"
                    />
                    {gallery.length > 1 && (
                      <div className="flex gap-2 w-full overflow-x-auto pt-1">
                        {gallery.map((src, idx) => (
                          <button
                            type="button"
                            key={`${src.slice(0, 20)}-${idx}`}
                            onClick={() => setActivePhotoIdx(idx)}
                            className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                              idx === activePhotoIdx ? 'border-iete-600' : 'border-slate-200'
                            }`}
                          >
                            <img src={src} alt="" className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="md:col-span-7 p-7 relative space-y-4">
              <button
                onClick={() => setActiveProduct(null)}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className="font-display font-bold text-xl text-iete-950 pr-8">
                {activeProduct.title}
              </h3>

              {(() => {
                const mem = activePlanId
                  ? computePlanDiscount(activeProduct.price, activeProduct.planDiscounts, activePlanId, { allowLegacyIsfFee: false })
                  : null;
                const shownPrice = mem?.hasDiscount ? mem.finalFee : activeProduct.price;
                return (
                  <div className="flex items-baseline gap-2.5 pb-3 border-b border-slate-100">
                    <span className="font-display font-extrabold text-2xl text-iete-950">
                      {shownPrice === 0 ? 'Free' : `₹${shownPrice}`}
                    </span>
                    <span className="text-xs text-slate-400 line-through">
                      M.R.P. ₹{mem?.hasDiscount ? activeProduct.price : activeProduct.mrp}
                    </span>
                    {mem?.hasDiscount && (
                      <span className="text-xs font-bold text-emerald-700">
                        Member {mem.label}
                      </span>
                    )}
                  </div>
                );
              })()}

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1.5">
                  Color: {selectedColor}
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeProduct.colors.map((c) => (
                    <button
                      key={c}
                      onClick={() => setSelectedColor(c)}
                      className={`px-3 py-1 rounded-md text-xs border cursor-pointer ${
                        selectedColor === c ? 'border-iete-600 bg-iete-50' : 'border-slate-300'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1.5">
                  Size: {selectedSize}
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeProduct.sizes.map((s) => (
                    <button
                      key={s}
                      onClick={() => setSelectedSize(s)}
                      className={`min-w-[40px] px-3 py-1.5 rounded-md text-xs font-bold border cursor-pointer ${
                        selectedSize === s ? 'border-iete-600 bg-iete-50' : 'border-slate-300'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {(activeProduct.highlights || []).map((h) => String(h ?? '').trim()).filter(Boolean).length > 0 && (
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {activeProduct.highlights
                    .map((h) => String(h ?? '').trim())
                    .filter(Boolean)
                    .map((h) => (
                      <li key={h}>• {h}</li>
                    ))}
                </ul>
              )}

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  onClick={() => {
                    handleQuickAdd(activeProduct, selectedSize, selectedColor);
                    setActiveProduct(null);
                  }}
                  className="py-2.5 rounded-full bg-iete-600 hover:bg-iete-700 text-xs font-bold text-white cursor-pointer"
                >
                  Add to Bag
                </button>
                <button
                  onClick={() => {
                    handleQuickAdd(activeProduct, selectedSize, selectedColor);
                    setActiveProduct(null);
                    onOpenCart();
                  }}
                  className="py-2.5 rounded-full bg-iete-950 hover:bg-iete-800 text-xs font-bold text-white cursor-pointer"
                >
                  Buy Now
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Campus pickup at ECE Block</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
