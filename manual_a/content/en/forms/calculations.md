---
title: Formats, checks and calculations
summary: Make form fields show amounts, percentages, dates and phone numbers, refuse values outside a range, and work out totals from other fields.
keywords: [format, number format, currency, percentage, date format, time format, zip code, phone number, mask, validate, range, calculate, sum, total, product, average, minimum, maximum, simplified field notation, calculation order, form script]
---

In [Prepare a form](tool:form-creator), a **Text field**, **Date** or
**Dropdown** has three more tabs in its properties:

- **Format**: how the value shows, and what can be typed.
- **Validate**: which values are accepted.
- **Calculate**: a value worked out from other fields.

They're saved as standard [form scripts](glossary:form-script), so they work
in Paperwing (with **Run form scripts** on, as it is unless you turn it off
in [Preferences](page:reference/preferences)) and in other apps that run form
scripts. A form opened from another app shows its settings on these tabs too.

## Format {#format}

Choose a **Format category**. An **Example** under it shows how a value will
look.

| Category | Settings | Example |
| --- | --- | --- |
| **None** | The value shows as typed. | |
| **Number** | **Decimal places** (0 to 10); **Separator style** (`1,234.56`, `1234.56`, `1.234,56`, `1234,56` or `1'234.56`); **Currency symbol** (**None**, dollar, euro, pound, yen, rupee, won, Swiss franc, krona or krone, real, rand) and **Symbol location** (before or after the number, with or without a space); **Negative number style**: **Show parentheses** and **Use red text**. | $1,234.50 |
| **Percentage** | **Decimal places** and **Separator style**. Typing 0.25 shows 25.00%. | 25.00% |
| **Date** | **Date format**: one of the standard formats, or **Custom**. | 03/14/2027 |
| **Time** | **Time format**: `HH:MM`, `h:MM tt`, `HH:MM:ss`, `h:MM:ss tt`, or **Custom**. | 2:30 PM |
| **Special** | **Special option**: **Zip code**, **Zip code + 4**, **Phone number**, **Social Security number**, or **Arbitrary mask**. | (555) 123-4567 |
| **Custom** | **Custom format script** and **Custom keystroke script**: scripts of your own for how the value shows and which keys are accepted. | |

With **Arbitrary mask**, type a **Mask**: `A` stands for a letter, `9` for a
digit, `O` for a letter or digit, `X` for any character; anything else is typed
as it is. For example `(999) 999-9999`, or `AA-9999` for a code like AB-1234.

A formatted field only changes how the value *shows*: the value itself stays
as typed (1234.5), so calculations and exported data use the plain number.

A **Date** field's format is always on its **Format** tab, as **Date format**.

## Validate {#validate}

| Choice | What it does |
| --- | --- |
| **Field value is not validated** | Anything can be typed (as the format allows). |
| **Field value is in range** | Only numbers from **From** to **To** are accepted. Leave one empty for no lower or upper limit. A value outside the range is refused, with a message saying why. |
| **Run custom validation script** | A script of your own decides whether the value is accepted. |

## Calculate {#calculate}

| Choice | What it does |
| --- | --- |
| **Value is not calculated** | People type the value. |
| **Value is the** … **of the fields** | The **sum (+)**, **product (x)**, **average**, **minimum** or **maximum** of the fields you pick. Click **Pick…** and tick the fields (**Select all** and **Clear** help), or type their names separated by commas. |
| **Simplified field notation** | A formula with field names, `+`, `-`, `*`, `/` and brackets, such as `(Price * Quantity) - Discount`. Mistakes are pointed out as you type. |
| **Custom calculation script** | A script of your own that sets the value. |

In simplified field notation, put a backslash before spaces and punctuation in
a field's name: `Unit\ price * Quantity`. A name can't start with a digit
unless it has a backslash before it (`\1st`).

A calculated field is usually made **Read only** (on **General**), so nobody
types over the result.

### An order form

1. Make text fields `Qty1`, `Price1` and `Line1` (and so on for each row), and
   one called `Total`.
2. Give the price, line and total fields the **Number** format with 2 decimal
   places and a currency symbol.
3. Select `Line1`, open **Calculate**, choose **Simplified field notation**,
   and type `Qty1 * Price1`. Do the same for each row.
4. Select `Total`, choose **Value is the**, **sum (+)**, click **Pick…** and
   tick every `Line` field.
5. Click **Apply fields**, then fill in a row to see the totals follow.

## Calculation order {#calculation-order}

When one calculated field uses another (a total of line totals), they must be
worked out in the right order. Open **Calculation order…** (on the
**Calculate** tab, or under **Form** in the left panel): it lists every
calculated field, in the order they're worked out. Select one and use **Up**
and **Down** (or {{kbd Alt+Up}} / {{kbd Alt+Down}}) so that each field comes
after the fields it uses, then click **OK**.

## Limits

- Formats, checks and calculations run only in apps that run form scripts.
  With **Run form scripts** off, or in an app without scripts, fields show
  values as typed and nothing is worked out.
- Custom scripts are written in the standard form-script language (a kind of
  JavaScript). In Paperwing they run sealed off from your files and the
  internet, so scripts that need those don't work here.
- **Zip code**, **Phone number** and **Social Security number** follow US
  formats. For other countries, use **Arbitrary mask**.
- Checkboxes, radio buttons and lists don't have these tabs; their values can
  still be used in other fields' calculations.

## Related pages

- [Field properties](page:forms/field-properties): the other tabs.
- [Form field actions](page:forms/actions): scripts and actions on clicks.
- [Prepare a form](tool:form-creator): placing fields.
- [Fill a form](tool:form-filler): what people see when they fill it in.
