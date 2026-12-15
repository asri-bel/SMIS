<?php
/**
 * SMIS - Public ID formatting / parsing.
 * backend/core/Ids.php
 *
 * The database uses INT surrogate keys, while the frontend speaks
 * prefixed, zero-padded string ids (e.g. "STU001", "ITM012", "u3").
 * These helpers translate between the two.
 */

declare(strict_types=1);

final class Ids
{
    /** Common prefixes used across the UI. */
    public const STUDENT   = 'STU';
    public const SCHOOL_CLASS = 'CLS';
    public const TEACHER   = 'T';
    public const STAFF     = 'STF';
    public const ITEM      = 'ITM';
    public const SUPPLIER  = 'SUP';
    public const REQUEST   = 'PR';
    public const RFQ       = 'RFQ';
    public const QUOTATION = 'QUO';
    public const ORDER     = 'PO';
    public const DELIVERY  = 'DEL';
    public const INVOICE   = 'INV';
    public const PAYMENT   = 'PAY';
    public const ROUTE     = 'RT';
    public const VEHICLE   = 'VH';
    public const TRIP      = 'TRP';
    public const INCIDENT  = 'INC';
    public const MAINT     = 'MR';
    public const ACTIVITY  = 'ACT';
    public const USER      = 'u';
    public const ASSET     = 'AST';
    public const MOVEMENT  = 'SM';

    /** Format an int id as a prefixed public id: (STU, 1) => STU001. */
    public static function format(string $prefix, $id, int $pad = 3): ?string
    {
        if ($id === null || $id === '') {
            return null;
        }
        return $prefix . str_pad((string) (int) $id, $pad, '0', STR_PAD_LEFT);
    }

    /**
     * Parse any public id (or raw number) back to an int.
     * "STU001" -> 1, "u3" -> 3, "12" -> 12. Returns null when no digits.
     */
    public static function parse($value): ?int
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (is_int($value)) {
            return $value;
        }
        $digits = preg_replace('/\D+/', '', (string) $value);
        if ($digits === '' || $digits === null) {
            return null;
        }
        return (int) $digits;
    }

    /** User ids are shown as "u"+id (lowercase, no padding). */
    public static function user($id): ?string
    {
        if ($id === null || $id === '') {
            return null;
        }
        return 'u' . (int) $id;
    }
}
