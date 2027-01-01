<StyledLayerDescriptor version="1.0.0" xmlns:ogc="http://www.opengis.net/ogc">
  <NamedLayer>
    <Name>roads</Name>
    <UserStyle>
      <Name>by-speed</Name>
      <Rule>
        <ogc:Filter>
          <ogc:PropertyIsGreaterThan>
            <ogc:PropertyName>speed</ogc:PropertyName>
            <ogc:Literal>80</ogc:Literal>
          </ogc:PropertyIsGreaterThan>
        </ogc:Filter>
        <LineSymbolizer>
          <Stroke><CssParameter name="stroke">#D73027</CssParameter></Stroke>
        </LineSymbolizer>
      </Rule>
      <Rule>
        <ogc:Filter>
          <ogc:PropertyIsEqualTo>
            <ogc:PropertyName>surface</ogc:PropertyName>
            <ogc:Literal>gravel</ogc:Literal>
          </ogc:PropertyIsEqualTo>
        </ogc:Filter>
        <LineSymbolizer>
          <Stroke><CssParameter name="stroke">#8C510A</CssParameter></Stroke>
        </LineSymbolizer>
      </Rule>
    </UserStyle>
  </NamedLayer>
</StyledLayerDescriptor>
