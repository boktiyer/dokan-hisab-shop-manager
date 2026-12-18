import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Delete, Receipt, ShoppingBag, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { pick } from '../i18n/translations';
import { formatCount, parseTakaToPoisha } from '../utils/money';

interface TapeItem {
  id: string;
  expression: string;
  result: number;
}

const BD_NOTES = [50, 100, 200, 500, 1000];

export function CalculatorPage() {
  const { lang, settings, fmtMoney, navigate, showToast } = useApp();

  const [display, setDisplay] = useState('0');
  const [storedValue, setStoredValue] = useState<number | null>(null);
  const [operator, setOperator] = useState<'+' | '-' | '*' | '/' | null>(null);
  const [waitingForOperand, setWaitingForOperand] = useState(false);
  const [memory, setMemory] = useState<number>(0);
  const [tape, setTape] = useState<TapeItem[]>([]);

  // Cash change helper state
  const [billText, setBillText] = useState('');
  const [cashGivenText, setCashGivenText] = useState('');

  const inputDigit = useCallback(
    (digit: string) => {
      if (waitingForOperand) {
        setDisplay(digit);
        setWaitingForOperand(false);
      } else {
        setDisplay((prev) => (prev === '0' ? digit : prev.length < 14 ? prev + digit : prev));
      }
    },
    [waitingForOperand]
  );

  const inputDecimal = useCallback(() => {
    if (waitingForOperand) {
      setDisplay('0.');
      setWaitingForOperand(false);
      return;
    }
    setDisplay((prev) => (prev.includes('.') ? prev : `${prev}.`));
  }, [waitingForOperand]);

  const clearAll = useCallback(() => {
    setDisplay('0');
    setStoredValue(null);
    setOperator(null);
    setWaitingForOperand(false);
  }, []);

  const backspace = useCallback(() => {
    if (waitingForOperand) return;
    setDisplay((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
  }, [waitingForOperand]);

  const performCalc = (a: number, b: number, op: '+' | '-' | '*' | '/'): number => {
    switch (op) {
      case '+':
        return Math.round((a + b) * 100) / 100;
      case '-':
        return Math.round((a - b) * 100) / 100;
      case '*':
        return Math.round(a * b * 100) / 100;
      case '/':
        return b === 0 ? 0 : Math.round((a / b) * 100) / 100;
    }
  };

  const handleOperator = useCallback(
    (nextOp: '+' | '-' | '*' | '/') => {
      const current = parseFloat(display);
      if (Number.isNaN(current)) return;

      if (storedValue === null) {
        setStoredValue(current);
      } else if (operator && !waitingForOperand) {
        const result = performCalc(storedValue, current, operator);
        setDisplay(String(result));
        setStoredValue(result);
        setTape((prev) => [
          {
            id: `${Date.now()}_${Math.random()}`,
            expression: `${storedValue} ${operator} ${current}`,
            result,
          },
          ...prev.slice(0, 19),
        ]);
      }
      setWaitingForOperand(true);
      setOperator(nextOp);
    },
    [display, storedValue, operator, waitingForOperand]
  );

  const handleEquals = useCallback(() => {
    if (operator === null || storedValue === null) return;
    const current = parseFloat(display);
    if (Number.isNaN(current)) return;
    const result = performCalc(storedValue, current, operator);
    const opSymbol = operator === '*' ? '×' : operator === '/' ? '÷' : operator;
    setTape((prev) => [
      {
        id: `${Date.now()}_${Math.random()}`,
        expression: `${storedValue} ${opSymbol} ${current}`,
        result,
      },
      ...prev.slice(0, 19),
    ]);
    setDisplay(String(result));
    setStoredValue(null);
    setOperator(null);
    setWaitingForOperand(true);
  }, [display, operator, storedValue]);

  const handlePercent = useCallback(() => {
    const current = parseFloat(display);
    if (Number.isNaN(current)) return;
    const result =
      storedValue !== null && (operator === '+' || operator === '-')
        ? Math.round(storedValue * (current / 100) * 100) / 100
        : Math.round((current / 100) * 10000) / 10000;
    setDisplay(String(result));
  }, [display, storedValue, operator]);

  // Keyboard support when not typing inside cash helper inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        inputDigit(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        inputDecimal();
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        handleOperator(e.key);
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handleEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        clearAll();
      } else if (e.key === '%') {
        e.preventDefault();
        handlePercent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inputDigit, inputDecimal, handleOperator, handleEquals, backspace, clearAll, handlePercent]);

  const currentVal = parseFloat(display);
  const currentPoisha =
    Number.isFinite(currentVal) && currentVal > 0 ? Math.round(currentVal * 100) : 0;

  const sendToPage = (target: 'sales' | 'expenses', amountPoisha: number) => {
    if (amountPoisha <= 0) return;
    navigate(target, { prefillAmountPoisha: amountPoisha });
  };

  // Cash change computation in integer poisha
  const parsedBill = parseTakaToPoisha(billText);
  const parsedGiven = parseTakaToPoisha(cashGivenText);
  const changePoisha =
    parsedBill.ok && parsedGiven.ok ? parsedGiven.poisha - parsedBill.poisha : null;

  const btnBase =
    'h-13 rounded-lg text-base font-semibold transition-colors flex items-center justify-center select-none';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Shopkeeper Calculator */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-slate-900">
            {pick(lang, 'হিসাব ক্যালকুলেটর', 'Shop Calculator')}
          </h2>
          {memory !== 0 && (
            <span className="text-xs font-medium text-blue-700 num-mono">
              M = {formatCount(memory, lang, settings.useBanglaDigits)}
            </span>
          )}
        </div>

        {/* Display Screen */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-4 text-right">
          <div className="h-5 text-xs text-slate-500 num-mono">
            {storedValue !== null && operator
              ? `${storedValue} ${operator === '*' ? '×' : operator === '/' ? '÷' : operator}`
              : ''}
          </div>
          <div className="text-3xl font-bold text-slate-900 num-mono truncate mt-0.5">
            {display}
          </div>
          {currentPoisha > 0 && (
            <div className="text-xs text-slate-500 num mt-1">{fmtMoney(currentPoisha)}</div>
          )}
        </div>

        {/* Memory Row */}
        <div className="grid grid-cols-4 gap-2 mb-2">
          <button
            type="button"
            onClick={() => setMemory(0)}
            className="py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            MC
          </button>
          <button
            type="button"
            onClick={() => {
              setDisplay(String(memory));
              setWaitingForOperand(true);
            }}
            className="py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            MR
          </button>
          <button
            type="button"
            onClick={() => setMemory((m) => Math.round((m + (parseFloat(display) || 0)) * 100) / 100)}
            className="py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            M+
          </button>
          <button
            type="button"
            onClick={() => setMemory((m) => Math.round((m - (parseFloat(display) || 0)) * 100) / 100)}
            className="py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            M-
          </button>
        </div>

        {/* Keypad */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={clearAll}
            className={`${btnBase} bg-red-50 text-red-700 hover:bg-red-100`}
          >
            AC
          </button>
          <button
            type="button"
            onClick={backspace}
            className={`${btnBase} bg-slate-100 text-slate-700 hover:bg-slate-200`}
            aria-label="Backspace"
          >
            <Delete className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={handlePercent}
            className={`${btnBase} bg-slate-100 text-slate-700 hover:bg-slate-200`}
          >
            %
          </button>
          <button
            type="button"
            onClick={() => handleOperator('/')}
            className={`${btnBase} bg-blue-50 text-blue-700 hover:bg-blue-100`}
          >
            ÷
          </button>

          {['7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => inputDigit(d)}
              className={`${btnBase} bg-white border border-slate-200 text-slate-900 hover:bg-slate-50`}
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleOperator('*')}
            className={`${btnBase} bg-blue-50 text-blue-700 hover:bg-blue-100`}
          >
            ×
          </button>

          {['4', '5', '6'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => inputDigit(d)}
              className={`${btnBase} bg-white border border-slate-200 text-slate-900 hover:bg-slate-50`}
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleOperator('-')}
            className={`${btnBase} bg-blue-50 text-blue-700 hover:bg-blue-100`}
          >
            −
          </button>

          {['1', '2', '3'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => inputDigit(d)}
              className={`${btnBase} bg-white border border-slate-200 text-slate-900 hover:bg-slate-50`}
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleOperator('+')}
            className={`${btnBase} bg-blue-50 text-blue-700 hover:bg-blue-100`}
          >
            +
          </button>

          <button
            type="button"
            onClick={() => inputDigit('0')}
            className={`${btnBase} bg-white border border-slate-200 text-slate-900 hover:bg-slate-50`}
          >
            0
          </button>
          <button
            type="button"
            onClick={() => {
              inputDigit('0');
              inputDigit('0');
            }}
            className={`${btnBase} bg-white border border-slate-200 text-slate-900 hover:bg-slate-50`}
          >
            00
          </button>
          <button
            type="button"
            onClick={inputDecimal}
            className={`${btnBase} bg-white border border-slate-200 text-slate-900 hover:bg-slate-50`}
          >
            .
          </button>
          <button
            type="button"
            onClick={handleEquals}
            className={`${btnBase} bg-blue-600 text-white hover:bg-blue-700`}
          >
            =
          </button>
        </div>

        {/* Direct Handoff Actions */}
        <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={currentPoisha <= 0}
            onClick={() => sendToPage('sales', currentPoisha)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            {pick(lang, 'বিক্রিতে বসান', 'Use as Sale')}
          </button>
          <button
            type="button"
            disabled={currentPoisha <= 0}
            onClick={() => sendToPage('expenses', currentPoisha)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg"
          >
            <Receipt className="w-3.5 h-3.5" />
            {pick(lang, 'খরচে বসান', 'Use as Expense')}
          </button>
        </div>
      </section>

      {/* Right Column: Cash Change Helper + Calculation Tape */}
      <div className="lg:col-span-7 space-y-6">
        {/* Cash Change Helper (খুচরা ফেরত হিসাব) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900">
            {pick(lang, 'খুচরা / ফেরত হিসাব', 'Cash Change Helper')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {pick(
              lang,
              'ক্রেতার বিল ও প্রদত্ত নোট লিখে দ্রুত ফেরত টাকার পরিমাণ দেখুন।',
              'Calculate exact change to return to a customer.'
            )}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {pick(lang, 'মোট বিল (টাকা)', 'Total Bill (BDT)')}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={billText}
                  onChange={(e) => setBillText(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-semibold num focus:border-blue-600 focus:outline-none"
                />
                {currentPoisha > 0 && (
                  <button
                    type="button"
                    onClick={() => setBillText(display)}
                    className="px-2.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap"
                  >
                    {pick(lang, 'হিসাব থেকে', 'From Calc')}
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {pick(lang, 'ক্রেতা দিয়েছেন (টাকা)', 'Cash Received (BDT)')}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={cashGivenText}
                onChange={(e) => setCashGivenText(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-semibold num focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">{pick(lang, 'নোট:', 'Quick Notes:')}</span>
            {BD_NOTES.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setCashGivenText(String(n))}
                className="px-3 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md num"
              >
                {fmtMoney(n * 100)}
              </button>
            ))}
          </div>

          {changePoisha !== null && (
            <div className="mt-4 p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">
                {changePoisha >= 0
                  ? pick(lang, 'ক্রেতাকে ফেরত দিতে হবে:', 'Change to Return:')
                  : pick(lang, 'আরও পাওয়া বাকি:', 'Still Due from Customer:')}
              </span>
              <span
                className={`text-2xl font-bold num ${
                  changePoisha >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {fmtMoney(Math.abs(changePoisha))}
              </span>
            </div>
          )}
        </section>

        {/* Calculation Tape */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {pick(lang, 'হিসাবের তালিকা (টেপ)', 'Calculation History Tape')}
            </h3>
            {tape.length > 0 && (
              <button
                type="button"
                onClick={() => setTape([])}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {pick(lang, 'মুছুন', 'Clear')}
              </button>
            )}
          </div>

          {tape.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              {pick(
                lang,
                'কীবোর্ড বা বাটন দিয়ে হিসাব করলে এখানে তালিকা দেখাবে।',
                'Calculations performed via keypad or keyboard will appear here.'
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {tape.map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="text-xs text-slate-500 num-mono">{item.expression} =</div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDisplay(String(item.result))}
                      className="text-sm font-bold text-slate-900 hover:text-blue-600 num-mono"
                    >
                      {item.result}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(String(item.result));
                        showToast(pick(lang, 'ফলাফল কপি হয়েছে।', 'Result copied.'), 'info');
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700"
                      title={pick(lang, 'কপি', 'Copy')}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
