extension String {
    /// Bazı dillerin klavyesi ٣ gibi kendi rakamlarını yazar; kanal numarası ve adres 0–9 ister.
    public var westernDigits: String {
        String(map { character in
            guard let value = character.wholeNumberValue, (0...9).contains(value) else { return character }
            return Character(String(value))
        })
    }
}
