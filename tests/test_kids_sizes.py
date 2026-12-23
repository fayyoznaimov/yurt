"""Детское не продаём: магазин иногда кладёт детскую вещь в мужской раздел, выдаёт её только размер-возраст."""
import unittest

import run


class KidsSizesTest(unittest.TestCase):
    def test_kids(self):
        for s in (["3-4 Yaş", "5-6 Yaş"], ["9M"], ["12 ay"], ["5 anni"], ["18 mesi", "24 mesi"], ["10 YAS"]):
            self.assertTrue(run.only_kids_sizes(s), s)

    def test_adults(self):
        for s in ([], None, ["M"], ["S", "M", "L"], ["42", "43"], ["30/32"], ["29-6 DROP"], ["0 AY"], ["one size"], ["2XL"],
                  ["50"], ["85 cm"], ["3-4 Yaş", "M"], ["40-41"], ["6"]):
            self.assertFalse(run.only_kids_sizes(s), s)

    def test_zero_months_is_one_size(self):
        self.assertEqual(run.clean_sizes(["0 AY", "one size"]), ["Единый размер"])


if __name__ == "__main__":
    unittest.main()
