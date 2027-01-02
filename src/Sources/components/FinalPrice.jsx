// Admin → Studio orders: the final amount of an order. The customer's points (discount now, reward on delivery) depend on it.
import React, { useState } from 'react';
import { Modal } from 'react-bootstrap';
import { useLang } from '../i18n/LanguageContext';
import { setFinalPrice } from '../studio/lib/api.js';
import { useLoyalty, discountFor, earnFor, pointsAr, pointsEn } from '../lib/loyalty';

export default function FinalPrice({ order, onClose, onSaved }) {
  const { tx } = useLang();
  const loyalty = useLoyalty();
  const [price, setPrice] = useState(order.final_price ?? order.estimate?.price ?? '');
  const [use, setUse] = useState(!!order.use_points);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const amount = Number(price) || 0;
  // نقاط الزبون المتاحة: تعود إليه نقاط خصم هذا الطلب، وتُسحب نقاط تسليمه، قبل الحساب من جديد
  const earned = Math.max(0, (order.account?.earned || 0) + (order.points_used || 0) - (order.points_earned || 0));
  const d = use ? discountFor(loyalty, earned, amount) : { points: 0, discount: 0 };
  const due = amount - d.discount;
  const gain = loyalty ? earnFor(loyalty.earn_rate, due) : 0;

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await setFinalPrice(order.id, amount, use));
    } catch (x) {
      setError(x.message);
      setBusy(false);
    }
  };

  return (
    <Modal show onHide={() => !busy && onClose()} centered>
      <form onSubmit={save}>
        <Modal.Header closeButton>
          <Modal.Title>{tx('Final amount', 'المبلغ النهائي')} <small dir="ltr" className="text-muted fs-6">{order.id}</small></Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <label className="d-block mb-3">{tx('Total for the order, before any discount ($)', 'مجموع الطلب قبل أي خصم ($)')}
            <input className="form-control" type="number" min="0.01" max="100000" step="0.01" required autoFocus inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          </label>
          {!order.user_id ? (
            <p className="text-muted mb-0">{tx('This order isn’t linked to an account, so it gets no points. Link it from “Edit”.', 'هذا الطلب غير مرتبط بحساب، لذلك لا نقاط عليه. اربطه من «تعديل».')}</p>
          ) : loyalty && (
            <>
              <label className="d-flex gap-2 align-items-center mb-2">
                <input type="checkbox" checked={use} disabled={!use && earned <= 0} onChange={(e) => setUse(e.target.checked)} />
                <span>{tx(`Use the customer’s points (has ${pointsEn(earned)} for discounts)`, `استعمل نقاط الزبون (لديه ${pointsAr(earned)} صالحة للخصم)`)}</span>
              </label>
              {order.use_points && order.final_price == null && <small className="text-primary d-block mb-2">{tx('The customer asked to use their points.', 'طلب الزبون استعمال نقاطه.')}</small>}
              {d.discount > 0 && <div>{tx('Discount', 'الخصم')}: <b dir="ltr">−${d.discount.toFixed(2)}</b> ({tx(pointsEn(d.points), pointsAr(d.points))})</div>}
              <div>{tx('To collect', 'المطلوب من الزبون')}: <b dir="ltr">${due.toFixed(2)}</b></div>
              <div className="text-muted">{tx(`Once delivered, the customer earns ${pointsEn(gain)}.`, `عند التسليم يكسب الزبون ${pointsAr(gain)}.`)}</div>
            </>
          )}
          {error && <p className="text-danger mt-2 mb-0">{error}</p>}
        </Modal.Body>
        <Modal.Footer>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose} disabled={busy}>{tx('Cancel', 'إلغاء')}</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? tx('Saving…', 'جارٍ الحفظ…') : tx('Save', 'حفظ')}</button>
        </Modal.Footer>
      </form>
    </Modal>
  );
}
